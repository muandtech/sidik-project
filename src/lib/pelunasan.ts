import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { GagalAksi } from "@/lib/aksi";
import { perbaruiAksesKrs } from "@/lib/akses-krs";
import { catatAudit } from "@/lib/audit";
import { formatBulan, formatRupiah } from "@/lib/format";
import { keteranganAuditTagihan } from "@/lib/keuangan";

// Pelunasan tagihan/termin bersama untuk ACC manual, konfirmasi mahasiswa, dan callback payment gateway
// (BR-SD-08). Dipisah dari file server action agar tidak dapat dipanggil langsung dari browser.

export type TagihanRow = RowDataPacket & {
  id: number;
  no_tagihan: string;
  tahun_akademik: string;
  periode: "Ganjil" | "Genap";
  jenis_pembayaran: string;
  jumlah: string;
  dibayar: string;
  status: "lunas" | "belum_lunas" | "cicilan";
  jatuh_tempo: string;
  mahasiswa_id: number;
  mahasiswa_user_id: number;
  status_terbit: "draf" | "terbit" | "batal";
};

export type TerminRow = RowDataPacket & {
  id: number;
  tagihan_id: number;
  termin_ke: number;
  jumlah: string;
  jatuh_tempo: string;
  status: "belum_bayar" | "lunas";
};

// Server action dapat dipanggil lewat POST langsung, jadi hak akses selalu diperiksa di sini.
/** "2026/2027" + Ganjil → "20261", sama dengan pola nomor tagihan. */
export function kodeNomor(t: Pick<TagihanRow, "tahun_akademik" | "periode">) {
  return `${t.tahun_akademik.slice(0, 4)}${t.periode === "Ganjil" ? 1 : 2}`;
}

export async function kunciTagihan(conn: PoolConnection, tagihanId: number) {
  const [rows] = await conn.query<TagihanRow[]>(
    `SELECT t.id, t.no_tagihan, t.tahun_akademik, t.periode, t.jenis_pembayaran, t.jumlah, t.dibayar, t.status,
            t.jatuh_tempo, t.status_terbit, m.id AS mahasiswa_id, m.user_id AS mahasiswa_user_id
       FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
      WHERE t.id = ? FOR UPDATE`,
    [tagihanId],
  );
  if (!rows[0]) throw new GagalAksi("Tagihan tidak ditemukan.");
  if (rows[0].status_terbit !== "terbit") throw new GagalAksi("Tagihan belum diterbitkan atau sudah dibatalkan.");
  return rows[0];
}

export async function kunciTermin(conn: PoolConnection, tagihanId: number) {
  const [rows] = await conn.query<TerminRow[]>(
    "SELECT id, tagihan_id, termin_ke, jumlah, jatuh_tempo, status FROM tagihan_termin WHERE tagihan_id = ? ORDER BY termin_ke FOR UPDATE",
    [tagihanId],
  );
  return rows;
}

/** Hitung ulang dibayar/status tagihan bercicilan dari termin-terminnya. */
export async function sinkronTagihan(conn: PoolConnection, tagihanId: number) {
  await conn.execute(
    `UPDATE tagihan t
       JOIN (SELECT tagihan_id, SUM(IF(status = 'lunas', jumlah, 0)) AS dibayar, MAX(tanggal_bayar) AS terakhir
               FROM tagihan_termin WHERE tagihan_id = ? GROUP BY tagihan_id) x ON x.tagihan_id = t.id
        SET t.dibayar = x.dibayar,
            t.status = CASE WHEN x.dibayar >= t.jumlah THEN 'lunas' WHEN x.dibayar > 0 THEN 'cicilan' ELSE 'belum_lunas' END,
            t.tanggal_bayar = IF(x.dibayar >= t.jumlah, x.terakhir, NULL),
            t.metode_bayar = IF(x.dibayar >= t.jumlah, 'Cicilan', NULL)`,
    [tagihanId],
  );
}

export async function kabariMahasiswa(
  conn: PoolConnection,
  userId: number,
  judul: string,
  pesan: string,
  aktivitas?: string,
) {
  await conn.execute(
    "INSERT INTO notifikasi (user_id, judul, pesan, tipe, tautan) VALUES (?, ?, ?, 'info', '/keuangan')",
    [userId, judul.slice(0, 160), pesan.slice(0, 255)],
  );
  if (aktivitas) {
    await conn.execute("INSERT INTO aktivitas (user_id, judul, ikon) VALUES (?, ?, 'bayar')", [
      userId,
      aktivitas.slice(0, 160),
    ]);
  }
}

export function labelTermin(t: Pick<TerminRow, "termin_ke" | "jatuh_tempo">) {
  return `Termin ${t.termin_ke} (${formatBulan(t.jatuh_tempo)})`;
}

export type Pembayaran = { tanggal: string; metode: string; catatan: string | null };

/**
 * Menandai satu termin lunas: kuitansi, audit, notifikasi, dan konfirmasi mahasiswa yang masih menunggu
 * untuk termin itu ikut ditutup. Dipakai oleh ACC langsung maupun penerimaan konfirmasi.
 */
export async function lunasiTermin(
  conn: PoolConnection,
  userId: number | null,
  tagihan: TagihanRow,
  termin: TerminRow,
  { tanggal, metode, catatan }: Pembayaran,
  sumber = "di-ACC lunas",
) {
  if (termin.status === "lunas") throw new GagalAksi(`${labelTermin(termin)} sudah lunas.`);

  await conn.execute(
    `UPDATE tagihan_termin
        SET status = 'lunas', tanggal_bayar = TIMESTAMP(?, CURTIME()), metode_bayar = ?, no_kuitansi = ?,
            diverifikasi_oleh = ?, diverifikasi_at = NOW(), catatan = ?
      WHERE id = ?`,
    [tanggal, metode, `KWT-${kodeNomor(tagihan)}-T${String(termin.id).padStart(5, "0")}`, userId, catatan, termin.id],
  );
  await sinkronTagihan(conn, tagihan.id);
  await tutupKonfirmasiMenunggu(conn, userId, tagihan.id, termin.id);
  await perbaruiAksesKrs(conn, tagihan.mahasiswa_id);

  const uraian = `${labelTermin(termin)} ${sumber} · ${metode}${catatan ? ` · ${catatan}` : ""}`;
  await catatAudit(userId, "tagihan_verifikasi", keteranganAuditTagihan(tagihan.no_tagihan, uraian), conn);
  await kabariMahasiswa(
    conn,
    tagihan.mahasiswa_user_id,
    `Pembayaran Cicilan ${formatBulan(termin.jatuh_tempo)} Diverifikasi`,
    `${labelTermin(termin)} sebesar ${formatRupiah(termin.jumlah)} telah dinyatakan lunas oleh Bagian Keuangan.`,
    `Pembayaran Cicilan UKT ${formatBulan(termin.jatuh_tempo)}`,
  );
  return `${labelTermin(termin)} berhasil di-ACC lunas.`;
}

/** Menandai tagihan bayar sekaligus lunas; pasangan lunasiTermin untuk tagihan tanpa cicilan. */
export async function lunasiTagihan(
  conn: PoolConnection,
  userId: number | null,
  tagihan: TagihanRow,
  { tanggal, metode, catatan }: Pembayaran,
  sumber = "di-ACC lunas",
) {
  if ((await kunciTermin(conn, tagihan.id)).length > 0) {
    throw new GagalAksi("Tagihan ini dicicil; verifikasi dilakukan per termin.");
  }
  if (tagihan.status === "lunas") throw new GagalAksi("Tagihan sudah lunas.");

  await conn.execute(
    `UPDATE tagihan
        SET status = 'lunas', dibayar = jumlah, tanggal_bayar = TIMESTAMP(?, CURTIME()), metode_bayar = ?,
            no_kuitansi = ?
      WHERE id = ?`,
    [tanggal, metode, `KWT-${kodeNomor(tagihan)}-P${String(tagihan.id).padStart(5, "0")}`, tagihan.id],
  );
  await tutupKonfirmasiMenunggu(conn, userId, tagihan.id, null);
  await perbaruiAksesKrs(conn, tagihan.mahasiswa_id);

  const uraian = `Pembayaran sekaligus ${sumber} · ${metode}${catatan ? ` · ${catatan}` : ""}`;
  await catatAudit(userId, "tagihan_verifikasi", keteranganAuditTagihan(tagihan.no_tagihan, uraian), conn);
  await kabariMahasiswa(
    conn,
    tagihan.mahasiswa_user_id,
    "Pembayaran Tagihan Diverifikasi",
    `${tagihan.jenis_pembayaran} ${tagihan.periode} ${tagihan.tahun_akademik} sebesar ${formatRupiah(tagihan.jumlah)} telah lunas.`,
    `Pembayaran ${tagihan.jenis_pembayaran} ${tagihan.periode} ${tagihan.tahun_akademik}`,
  );
  return "Tagihan berhasil di-ACC lunas.";
}

/** Konfirmasi yang masih menunggu untuk sasaran yang baru lunas dianggap diterima. */
export async function tutupKonfirmasiMenunggu(conn: PoolConnection, userId: number | null, tagihanId: number, terminId: number | null) {
  await conn.execute(
    `UPDATE konfirmasi_pembayaran SET status = 'diterima', diproses_oleh = ?, diproses_at = NOW()
      WHERE tagihan_id = ? AND termin_id <=> ? AND status = 'menunggu'`,
    [userId, tagihanId, terminId],
  );
}

export async function adaKonfirmasiMenunggu(conn: PoolConnection, tagihanId: number) {
  const [[row]] = await conn.query<(RowDataPacket & { jumlah: number })[]>(
    "SELECT COUNT(*) AS jumlah FROM konfirmasi_pembayaran WHERE tagihan_id = ? AND status = 'menunggu'",
    [tagihanId],
  );
  return Number(row.jumlah) > 0;
}

export async function terminDari(conn: PoolConnection, terminId: number) {
  const [[ref]] = await conn.query<(RowDataPacket & { tagihan_id: number })[]>(
    "SELECT tagihan_id FROM tagihan_termin WHERE id = ?",
    [terminId],
  );
  if (!ref) throw new GagalAksi("Termin tidak ditemukan.");
  const tagihan = await kunciTagihan(conn, ref.tagihan_id);
  const termin = (await kunciTermin(conn, tagihan.id)).find((t) => t.id === terminId)!;
  return { tagihan, termin };
}


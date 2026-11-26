"use server";

import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { refresh } from "next/cache";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { formatBulan, tanggalHariIniWib } from "@/lib/format";
import { perbaruiAksesKrs } from "@/lib/akses-krs";
import { bentukTermin } from "@/lib/cicilan";
import { keteranganAuditTagihan } from "@/lib/keuangan";
import { getPengaturan } from "@/lib/konfigurasi";
import { GagalAksi } from "@/lib/aksi";
import {
  adaKonfirmasiMenunggu,
  kabariMahasiswa,
  kunciTagihan,
  kunciTermin,
  labelTermin,
  lunasiTagihan,
  lunasiTermin,
  sinkronTagihan,
  terminDari,
  type Pembayaran,
} from "@/lib/pelunasan";
import { getSessionUser } from "@/lib/session";

export type AksiState = { error?: string; sukses?: string };


async function requireKeuangan() {
  const user = await getSessionUser();
  if (!user || user.role !== "keuangan") throw new Error("Hanya Admin Keuangan yang dapat mengubah tagihan.");
  return user;
}

async function jalankan(aksi: () => Promise<string>): Promise<AksiState> {
  try {
    const sukses = await aksi();
    refresh();
    return { sukses };
  } catch (error) {
    if (error instanceof GagalAksi) return { error: error.message };
    throw error;
  }
}

function idDari(formData: FormData, key: string) {
  const id = Number(formData.get(key));
  if (!Number.isInteger(id) || id <= 0) throw new GagalAksi("Data tidak valid. Muat ulang halaman lalu coba lagi.");
  return id;
}

function teks(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

/** Validasi tanggal bayar (YYYY-MM-DD) dan metode bayar dari daftar di tabel pengaturan. */
async function bacaPembayaran(formData: FormData) {
  const tanggal = teks(formData, "tanggal_bayar");
  const metode = teks(formData, "metode_bayar");
  const catatan = teks(formData, "catatan").slice(0, 255) || null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(tanggal))) {
    throw new GagalAksi("Tanggal bayar wajib diisi.");
  }
  if (tanggal > tanggalHariIniWib()) throw new GagalAksi("Tanggal bayar tidak boleh melewati hari ini.");

  const { metode_bayar_manual } = await getPengaturan();
  const daftarMetode = (metode_bayar_manual ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  if (!daftarMetode.includes(metode)) throw new GagalAksi("Pilih metode pembayaran.");

  return { tanggal, metode, catatan };
}

function bacaAlasan(formData: FormData) {
  const alasan = teks(formData, "alasan");
  if (alasan.length < 5) throw new GagalAksi("Alasan koreksi wajib diisi (minimal 5 karakter).");
  return alasan.slice(0, 200);
}

/** ACC satu termin cicilan bulanan sebagai lunas (verifikasi manual, BR-SD-08). */
export async function accTermin(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const terminId = idDari(formData, "termin_id");
    const pembayaran = await bacaPembayaran(formData);

    return withTransaction(async (conn) => {
      const { tagihan, termin } = await terminDari(conn, terminId);
      return lunasiTermin(conn, user.userId, tagihan, termin, pembayaran);
    });
  });
}

/** Membatalkan status lunas satu termin dengan alasan wajib (koreksi, BR-SD-10). */
export async function batalkanTermin(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const terminId = idDari(formData, "termin_id");
    const alasan = bacaAlasan(formData);

    return withTransaction(async (conn) => {
      const { tagihan, termin } = await terminDari(conn, terminId);
      if (termin.status !== "lunas") throw new GagalAksi(`${labelTermin(termin)} belum dibayar.`);

      await conn.execute(
        `UPDATE tagihan_termin
            SET status = 'belum_bayar', tanggal_bayar = NULL, metode_bayar = NULL, no_kuitansi = NULL,
                diverifikasi_oleh = NULL, diverifikasi_at = NULL, catatan = ?
          WHERE id = ?`,
        [`Dibatalkan: ${alasan}`, termin.id],
      );
      await sinkronTagihan(conn, tagihan.id);
      await perbaruiAksesKrs(conn, tagihan.mahasiswa_id);

      await catatAudit(
        user.userId,
        "tagihan_koreksi",
        keteranganAuditTagihan(tagihan.no_tagihan, `${labelTermin(termin)} dibatalkan menjadi belum bayar · ${alasan}`),
        conn,
      );
      await kabariMahasiswa(
        conn,
        tagihan.mahasiswa_user_id,
        `Koreksi Pembayaran Cicilan ${formatBulan(termin.jatuh_tempo)}`,
        `Status ${labelTermin(termin)} dikoreksi menjadi belum bayar. Alasan: ${alasan}`,
      );
      return `${labelTermin(termin)} dikembalikan menjadi belum bayar.`;
    });
  });
}

/** ACC tagihan yang dibayar sekaligus (tanpa cicilan). */
export async function accTagihan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const tagihanId = idDari(formData, "tagihan_id");
    const pembayaran = await bacaPembayaran(formData);

    return withTransaction(async (conn) => lunasiTagihan(conn, user.userId, await kunciTagihan(conn, tagihanId), pembayaran));
  });
}

/** Membatalkan status lunas tagihan bayar sekaligus dengan alasan wajib. */
export async function batalkanTagihan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const tagihanId = idDari(formData, "tagihan_id");
    const alasan = bacaAlasan(formData);

    return withTransaction(async (conn) => {
      const tagihan = await kunciTagihan(conn, tagihanId);
      if ((await kunciTermin(conn, tagihan.id)).length > 0) {
        throw new GagalAksi("Tagihan ini dicicil; koreksi dilakukan per termin.");
      }
      if (tagihan.status !== "lunas") throw new GagalAksi("Tagihan belum lunas.");

      await conn.execute(
        `UPDATE tagihan
            SET status = 'belum_lunas', dibayar = 0, tanggal_bayar = NULL, metode_bayar = NULL, no_kuitansi = NULL
          WHERE id = ?`,
        [tagihan.id],
      );
      await perbaruiAksesKrs(conn, tagihan.mahasiswa_id);
      await catatAudit(
        user.userId,
        "tagihan_koreksi",
        keteranganAuditTagihan(tagihan.no_tagihan, `Status lunas dibatalkan · ${alasan}`),
        conn,
      );
      await kabariMahasiswa(
        conn,
        tagihan.mahasiswa_user_id,
        "Koreksi Pembayaran Tagihan",
        `Status ${tagihan.jenis_pembayaran} ${tagihan.periode} ${tagihan.tahun_akademik} dikoreksi menjadi belum lunas. Alasan: ${alasan}`,
      );
      return "Status lunas dibatalkan.";
    });
  });
}

/** Memecah tagihan yang belum dibayar menjadi cicilan bulanan (FR-KEU-08). */
export async function pecahCicilan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const tagihanId = idDari(formData, "tagihan_id");
    const jumlahTermin = Number(formData.get("jumlah_termin"));
    const mulai = teks(formData, "mulai");
    const maks = Number((await getPengaturan()).cicilan_maks_termin);

    if (!Number.isInteger(maks) || maks < 2) {
      throw new GagalAksi('Pengaturan "cicilan_maks_termin" belum diisi dengan angka ≥ 2.');
    }
    if (!Number.isInteger(jumlahTermin) || jumlahTermin < 2 || jumlahTermin > maks) {
      throw new GagalAksi(`Jumlah termin harus 2–${maks}.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai) || Number.isNaN(Date.parse(mulai))) {
      throw new GagalAksi("Jatuh tempo termin pertama wajib diisi.");
    }

    return withTransaction(async (conn) => {
      const tagihan = await kunciTagihan(conn, tagihanId);
      if ((await kunciTermin(conn, tagihan.id)).length > 0) throw new GagalAksi("Tagihan ini sudah dicicil.");
      if (tagihan.status !== "belum_lunas" || Number(tagihan.dibayar) > 0) {
        throw new GagalAksi("Hanya tagihan yang belum dibayar sama sekali yang dapat dicicil.");
      }
      if (await adaKonfirmasiMenunggu(conn, tagihan.id)) {
        throw new GagalAksi("Mahasiswa sudah mengirim konfirmasi pembayaran; proses konfirmasi itu dulu.");
      }

      await bentukTermin(conn, tagihan.id, Number(tagihan.jumlah), jumlahTermin, mulai);

      await catatAudit(
        user.userId,
        "tagihan_cicilan",
        keteranganAuditTagihan(tagihan.no_tagihan, `Dipecah menjadi ${jumlahTermin} termin bulanan mulai ${formatBulan(mulai)}`),
        conn,
      );
      await kabariMahasiswa(
        conn,
        tagihan.mahasiswa_user_id,
        "Tagihan Dapat Dicicil",
        `${tagihan.jenis_pembayaran} ${tagihan.periode} ${tagihan.tahun_akademik} dibagi menjadi ${jumlahTermin} cicilan bulanan mulai ${formatBulan(mulai)}.`,
      );
      return `Tagihan dipecah menjadi ${jumlahTermin} termin bulanan.`;
    });
  });
}

/** Menggabungkan kembali cicilan menjadi bayar sekaligus; hanya bila belum ada termin yang dibayar (BR-SD-10). */
export async function gabungCicilan(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const tagihanId = idDari(formData, "tagihan_id");

    return withTransaction(async (conn) => {
      const tagihan = await kunciTagihan(conn, tagihanId);
      const termin = await kunciTermin(conn, tagihan.id);
      if (termin.length === 0) throw new GagalAksi("Tagihan ini tidak dicicil.");
      if (termin.some((t) => t.status === "lunas")) {
        throw new GagalAksi("Sudah ada termin yang dibayar; batalkan dulu termin tersebut bila memang perlu dikoreksi.");
      }
      if (await adaKonfirmasiMenunggu(conn, tagihan.id)) {
        throw new GagalAksi("Ada konfirmasi pembayaran yang menunggu untuk cicilan ini; proses konfirmasi itu dulu.");
      }

      await conn.execute("DELETE FROM tagihan_termin WHERE tagihan_id = ?", [tagihan.id]);
      await conn.execute(
        "UPDATE tagihan SET jatuh_tempo = ?, dibayar = 0, status = 'belum_lunas', tanggal_bayar = NULL, metode_bayar = NULL WHERE id = ?",
        [termin[0].jatuh_tempo, tagihan.id],
      );
      await catatAudit(
        user.userId,
        "tagihan_cicilan",
        keteranganAuditTagihan(tagihan.no_tagihan, "Cicilan digabung kembali menjadi bayar sekaligus"),
        conn,
      );
      return "Cicilan digabung kembali menjadi bayar sekaligus.";
    });
  });
}

type KonfirmasiRow = RowDataPacket & {
  id: number;
  tagihan_id: number;
  termin_id: number | null;
  tanggal_transfer: string;
  metode_bayar: string;
  bank_pengirim: string;
  nama_pengirim: string;
  status: "menunggu" | "diterima" | "ditolak";
};

async function kunciKonfirmasi(conn: PoolConnection, id: number) {
  const [[row]] = await conn.query<KonfirmasiRow[]>(
    `SELECT id, tagihan_id, termin_id, tanggal_transfer, metode_bayar, bank_pengirim, nama_pengirim, status
       FROM konfirmasi_pembayaran WHERE id = ? FOR UPDATE`,
    [id],
  );
  if (!row) throw new GagalAksi("Konfirmasi tidak ditemukan.");
  if (row.status !== "menunggu") throw new GagalAksi("Konfirmasi ini sudah diproses.");
  return row;
}

/** Menerima konfirmasi mahasiswa: tagihan/termin langsung di-ACC lunas memakai data transfer dari konfirmasi. */
export async function terimaKonfirmasi(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const id = idDari(formData, "konfirmasi_id");
    const catatanAdmin = teks(formData, "catatan").slice(0, 150);

    return withTransaction(async (conn) => {
      const k = await kunciKonfirmasi(conn, id);
      const pembayaran: Pembayaran = {
        tanggal: k.tanggal_transfer,
        metode: k.metode_bayar,
        catatan: `${k.bank_pengirim} a.n. ${k.nama_pengirim}${catatanAdmin ? ` · ${catatanAdmin}` : ""}`.slice(0, 255),
      };
      const sumber = `di-ACC lunas dari konfirmasi #${k.id}`;

      if (k.termin_id) {
        const { tagihan, termin } = await terminDari(conn, k.termin_id);
        return lunasiTermin(conn, user.userId, tagihan, termin, pembayaran, sumber);
      }
      return lunasiTagihan(conn, user.userId, await kunciTagihan(conn, k.tagihan_id), pembayaran, sumber);
    });
  });
}

/** Menolak konfirmasi mahasiswa dengan alasan wajib; mahasiswa dapat mengirim ulang. */
export async function tolakKonfirmasi(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const id = idDari(formData, "konfirmasi_id");
    const alasan = teks(formData, "alasan");
    if (alasan.length < 5) throw new GagalAksi("Alasan penolakan wajib diisi (minimal 5 karakter).");

    return withTransaction(async (conn) => {
      const k = await kunciKonfirmasi(conn, id);
      const tagihan = await kunciTagihan(conn, k.tagihan_id);
      const termin = k.termin_id ? (await kunciTermin(conn, tagihan.id)).find((t) => t.id === k.termin_id) : undefined;
      const sasaran = termin ? labelTermin(termin) : "pembayaran sekaligus";

      await conn.execute(
        "UPDATE konfirmasi_pembayaran SET status = 'ditolak', alasan_tolak = ?, diproses_oleh = ?, diproses_at = NOW() WHERE id = ?",
        [alasan.slice(0, 255), user.userId, k.id],
      );
      await catatAudit(
        user.userId,
        "tagihan_konfirmasi_ditolak",
        keteranganAuditTagihan(tagihan.no_tagihan, `Konfirmasi #${k.id} untuk ${sasaran} ditolak · ${alasan}`),
        conn,
      );
      await kabariMahasiswa(
        conn,
        tagihan.mahasiswa_user_id,
        "Konfirmasi Pembayaran Ditolak",
        `Konfirmasi ${sasaran} ditolak. Alasan: ${alasan}. Silakan kirim ulang bukti yang benar.`,
      );
      return "Konfirmasi ditolak dan mahasiswa sudah diberi tahu.";
    });
  });
}

/**
 * Dispensasi KRS (BR-SD-02): Admin Keuangan membuka akses KRS walau tagihan belum memenuhi syarat.
 * Tanpa dispensasi, akses KRS mengikuti status bayar secara otomatis (FR-KEU-11).
 */
export async function aturBolehKrs(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireKeuangan();
  return jalankan(async () => {
    const mahasiswaId = idDari(formData, "mahasiswa_id");
    const dispensasi = formData.get("dispensasi") === "1" ? 1 : 0;
    return withTransaction(async (conn) => {
      const [[m]] = await conn.query<(RowDataPacket & { nama: string })[]>("SELECT nama FROM mahasiswa WHERE id = ? FOR UPDATE", [mahasiswaId]);
      if (!m) throw new GagalAksi("Mahasiswa tidak ditemukan.");
      await conn.execute("UPDATE mahasiswa SET dispensasi_krs = ? WHERE id = ?", [dispensasi, mahasiswaId]);
      await perbaruiAksesKrs(conn, mahasiswaId);
      await catatAudit(user.userId, "krs_akses", `${m.nama} → dispensasi KRS ${dispensasi ? "diberikan" : "dicabut"}`, conn);
      return dispensasi ? `Dispensasi KRS diberikan kepada ${m.nama}.` : `Dispensasi KRS ${m.nama} dicabut; akses mengikuti status bayar.`;
    });
  });
}

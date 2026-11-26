"use server";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { refresh } from "next/cache";
import { catatAudit } from "@/lib/audit";
import { hapusBukti, simpanBukti } from "@/lib/bukti-bayar";
import { withTransaction } from "@/lib/db";
import { formatBulan, formatRupiah, tanggalHariIniWib } from "@/lib/format";
import { keteranganAuditTagihan } from "@/lib/keuangan";
import { getPengaturan } from "@/lib/konfigurasi";
import { getSessionUser } from "@/lib/session";

export type KonfirmasiState = {
  error?: string;
  sukses?: string;
  /** Isian terakhir agar form tidak kosong lagi saat validasi gagal (berkas harus dipilih ulang). */
  nilai?: Record<string, string>;
};

const FIELD = ["sasaran", "tanggal_transfer", "metode_bayar", "bank_pengirim", "nama_pengirim", "catatan"] as const;

class GagalKirim extends Error {}

function daftar(nilai: string | undefined) {
  return (nilai ?? "").split(",").map((m) => m.trim()).filter(Boolean);
}

/** Mahasiswa mengirim bukti transfer untuk satu tagihan bayar sekaligus atau satu termin cicilan (FR-KEU-07). */
export async function kirimKonfirmasi(_prev: KonfirmasiState, formData: FormData): Promise<KonfirmasiState> {
  // Server action dapat dipanggil lewat POST langsung, jadi hak akses selalu diperiksa di sini.
  const user = await getSessionUser();
  if (!user || user.role !== "mahasiswa") throw new Error("Hanya mahasiswa yang dapat mengirim konfirmasi pembayaran.");

  const nilai = Object.fromEntries(FIELD.map((f) => [f, String(formData.get(f) ?? "").trim()]));
  const gagal = (error: string): KonfirmasiState => ({ error, nilai });

  const [jenis, idTeks] = nilai.sasaran.split("-");
  const sasaranId = Number(idTeks);
  if (!["tagihan", "termin"].includes(jenis) || !Number.isInteger(sasaranId) || sasaranId <= 0) {
    return gagal("Pilih tagihan atau cicilan yang dibayar.");
  }
  const hariIni = tanggalHariIniWib();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nilai.tanggal_transfer) || Number.isNaN(Date.parse(nilai.tanggal_transfer))) {
    return gagal("Tanggal transfer wajib diisi.");
  }
  if (nilai.tanggal_transfer > hariIni) return gagal("Tanggal transfer tidak boleh melewati hari ini.");

  const pengaturan = await getPengaturan();
  if (!daftar(pengaturan.konfirmasi_metode_bayar).includes(nilai.metode_bayar)) return gagal("Pilih metode pembayaran.");
  if (nilai.bank_pengirim.length < 2) return gagal("Bank pengirim wajib diisi.");
  if (nilai.nama_pengirim.length < 3) return gagal("Nama pemilik rekening pengirim wajib diisi.");

  const maksMb = Number(pengaturan.konfirmasi_maks_berkas_mb) || 2;
  const bukti = formData.get("bukti");
  if (!(bukti instanceof File)) return gagal("Unggah bukti transfer (JPG, PNG, atau PDF).");

  // Berkas disimpan dulu; bila pemeriksaan di database gagal, berkas dihapus lagi di blok catch.
  const disimpan = await simpanBukti(bukti, maksMb);
  if (typeof disimpan === "string") return gagal(disimpan);

  try {
    const pesan = await withTransaction(async (conn) => {
      // Kunci tagihan milik mahasiswa ini agar dua kiriman bersamaan tidak lolos pemeriksaan "menunggu".
      const [[tagihan]] = await conn.query<
        (RowDataPacket & {
          id: number;
          no_tagihan: string;
          jenis_pembayaran: string;
          periode: string;
          tahun_akademik: string;
          jumlah: string;
          status: string;
          jumlah_termin: number;
        })[]
      >(
        `SELECT t.id, t.no_tagihan, t.jenis_pembayaran, t.periode, t.tahun_akademik, t.jumlah, t.status,
                (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id) AS jumlah_termin
           FROM tagihan t
           JOIN mahasiswa m ON m.id = t.mahasiswa_id
          WHERE m.user_id = ? AND t.status_terbit = 'terbit' AND t.id = ${jenis === "termin" ? "(SELECT tagihan_id FROM tagihan_termin WHERE id = ?)" : "?"}
          FOR UPDATE`,
        [user.userId, sasaranId],
      );
      if (!tagihan) throw new GagalKirim("Tagihan tidak ditemukan.");

      let terminId: number | null = null;
      let jumlah = tagihan.jumlah;
      let sasaran: string;
      if (jenis === "termin") {
        const [[termin]] = await conn.query<
          (RowDataPacket & { id: number; termin_ke: number; jumlah: string; jatuh_tempo: string; status: string })[]
        >("SELECT id, termin_ke, jumlah, jatuh_tempo, status FROM tagihan_termin WHERE id = ? AND tagihan_id = ?", [
          sasaranId,
          tagihan.id,
        ]);
        if (!termin) throw new GagalKirim("Cicilan tidak ditemukan.");
        if (termin.status === "lunas") throw new GagalKirim("Cicilan ini sudah lunas.");
        terminId = termin.id;
        jumlah = termin.jumlah;
        sasaran = `Cicilan ${formatBulan(termin.jatuh_tempo)} (Termin ${termin.termin_ke})`;
      } else {
        if (Number(tagihan.jumlah_termin) > 0) throw new GagalKirim("Tagihan ini dicicil; pilih cicilan bulan yang dibayar.");
        if (tagihan.status === "lunas") throw new GagalKirim("Tagihan ini sudah lunas.");
        sasaran = `${tagihan.jenis_pembayaran} ${tagihan.periode} ${tagihan.tahun_akademik}`;
      }

      const [[menunggu]] = await conn.query<(RowDataPacket & { jumlah: number })[]>(
        "SELECT COUNT(*) AS jumlah FROM konfirmasi_pembayaran WHERE tagihan_id = ? AND termin_id <=> ? AND status = 'menunggu'",
        [tagihan.id, terminId],
      );
      if (Number(menunggu.jumlah) > 0) {
        throw new GagalKirim(`Konfirmasi untuk ${sasaran} sudah dikirim dan sedang menunggu verifikasi.`);
      }

      const [hasil] = await conn.execute<ResultSetHeader>(
        `INSERT INTO konfirmasi_pembayaran
           (tagihan_id, termin_id, jumlah, tanggal_transfer, metode_bayar, bank_pengirim, nama_pengirim, catatan,
            berkas, berkas_tipe, berkas_nama_asli)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tagihan.id,
          terminId,
          jumlah,
          nilai.tanggal_transfer,
          nilai.metode_bayar,
          nilai.bank_pengirim.slice(0, 60),
          nilai.nama_pengirim.slice(0, 120),
          nilai.catatan.slice(0, 255) || null,
          disimpan.berkas,
          disimpan.tipe,
          disimpan.namaAsli,
        ],
      );
      await catatAudit(
        user.userId,
        "tagihan_konfirmasi",
        keteranganAuditTagihan(
          tagihan.no_tagihan,
          `Mahasiswa mengirim konfirmasi #${hasil.insertId} untuk ${sasaran} · ${formatRupiah(jumlah)} · ${nilai.metode_bayar}`,
        ),
        conn,
      );
      await conn.execute("INSERT INTO aktivitas (user_id, judul, ikon) VALUES (?, ?, 'bayar')", [
        user.userId,
        `Mengirim konfirmasi pembayaran ${sasaran}`.slice(0, 160),
      ]);
      return `Konfirmasi ${sasaran} terkirim. Status menjadi Lunas setelah diverifikasi Bagian Keuangan.`;
    });
    refresh();
    return { sukses: pesan };
  } catch (error) {
    await hapusBukti(disimpan.berkas);
    if (error instanceof GagalKirim) return gagal(error.message);
    throw error;
  }
}

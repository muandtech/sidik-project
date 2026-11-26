import "server-only";
import { query, queryOne } from "@/lib/db";
import { formatBulan } from "@/lib/format";

// Query konfirmasi pembayaran manual (FR-KEU-07) untuk mahasiswa dan Admin Keuangan.

export type StatusKonfirmasi = "menunggu" | "diterima" | "ditolak";

export type Konfirmasi = {
  id: number;
  tagihan_id: number;
  termin_id: number | null;
  termin_ke: number | null;
  /** Jatuh tempo termin, atau tagihan bila dibayar sekaligus. */
  jatuh_tempo: string;
  jumlah: string;
  tanggal_transfer: string;
  metode_bayar: string;
  bank_pengirim: string;
  nama_pengirim: string;
  catatan: string | null;
  berkas_tipe: string;
  berkas_nama_asli: string;
  status: StatusKonfirmasi;
  alasan_tolak: string | null;
  diproses_oleh_nama: string | null;
  diproses_at: string | null;
  created_at: string;
  no_tagihan: string;
  jenis_pembayaran: string;
  semester_ke: number;
  periode: "Ganjil" | "Genap";
  tahun_akademik: string;
};

export type KonfirmasiAdmin = Konfirmasi & { nim: string; nama: string; prodi: string; jenjang: string };

const KONFIRMASI_SELECT = `SELECT k.id, k.tagihan_id, k.termin_id, tt.termin_ke,
         COALESCE(tt.jatuh_tempo, t.jatuh_tempo) AS jatuh_tempo, k.jumlah, k.tanggal_transfer, k.metode_bayar,
         k.bank_pengirim, k.nama_pengirim, k.catatan, k.berkas_tipe, k.berkas_nama_asli, k.status, k.alasan_tolak,
         COALESCE(u.nama, u.username) AS diproses_oleh_nama, k.diproses_at, k.created_at,
         t.no_tagihan, t.jenis_pembayaran, t.semester_ke, t.periode, t.tahun_akademik,
         m.nim, m.nama, p.nama AS prodi, p.jenjang
    FROM konfirmasi_pembayaran k
    JOIN tagihan t ON t.id = k.tagihan_id
    JOIN mahasiswa m ON m.id = t.mahasiswa_id
    JOIN prodi p ON p.id = m.prodi_id
    LEFT JOIN tagihan_termin tt ON tt.id = k.termin_id
    LEFT JOIN users u ON u.id = k.diproses_oleh`;

/** Riwayat konfirmasi milik satu mahasiswa, terbaru lebih dulu. */
export function getKonfirmasiMahasiswa(mahasiswaId: number) {
  return query<Konfirmasi>(
    `${KONFIRMASI_SELECT} WHERE t.mahasiswa_id = ? ORDER BY k.created_at DESC, k.id DESC`,
    [mahasiswaId],
  );
}

/** Daftar konfirmasi untuk Admin Keuangan; yang menunggu diurutkan dari yang paling lama. */
export function getKonfirmasiAdmin(status: StatusKonfirmasi | "") {
  return query<KonfirmasiAdmin>(
    `${KONFIRMASI_SELECT}
      ${status ? "WHERE k.status = ?" : ""}
      ORDER BY k.status = 'menunggu' DESC,
               IF(k.status = 'menunggu', k.created_at, NULL) ASC,
               COALESCE(k.diproses_at, k.created_at) DESC, k.id DESC
      LIMIT 200`,
    status ? [status] : [],
  );
}

export function getKonfirmasiTagihan(tagihanId: number) {
  return query<KonfirmasiAdmin>(`${KONFIRMASI_SELECT} WHERE k.tagihan_id = ? ORDER BY k.created_at DESC, k.id DESC`, [
    tagihanId,
  ]);
}

export async function getJumlahKonfirmasiMenunggu() {
  const row = await queryOne<{ jumlah: number }>(
    "SELECT COUNT(*) AS jumlah FROM konfirmasi_pembayaran WHERE status = 'menunggu'",
  );
  return Number(row?.jumlah ?? 0);
}

/** Data berkas bukti beserta user pemilik tagihan, untuk pemeriksaan hak akses saat diunduh. */
export function getBerkasKonfirmasi(id: number) {
  return queryOne<{ berkas: string; berkas_tipe: string; berkas_nama_asli: string; mahasiswa_user_id: number }>(
    `SELECT k.berkas, k.berkas_tipe, k.berkas_nama_asli, m.user_id AS mahasiswa_user_id
       FROM konfirmasi_pembayaran k
       JOIN tagihan t ON t.id = k.tagihan_id
       JOIN mahasiswa m ON m.id = t.mahasiswa_id
      WHERE k.id = ?`,
    [id],
  );
}

/** Label sasaran konfirmasi: "Cicilan Oktober 2026 (Termin 2)" atau "UKT Sem. 3 Ganjil 2026/2027". */
export function labelSasaran(
  k: Pick<Konfirmasi, "termin_ke" | "jatuh_tempo" | "jenis_pembayaran" | "semester_ke" | "periode" | "tahun_akademik">,
) {
  return k.termin_ke
    ? `Cicilan ${formatBulan(k.jatuh_tempo)} (Termin ${k.termin_ke})`
    : `${k.jenis_pembayaran} Sem. ${k.semester_ke} ${k.periode} ${k.tahun_akademik}`;
}

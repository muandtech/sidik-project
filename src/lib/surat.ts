import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { formatTanggalPanjang } from "@/lib/format";

// Pengisian template surat (FR-LAY-06): penanda {{kunci}} diganti data mahasiswa saat surat diterbitkan.

export const PENANDA = ["nama", "nim", "prodi", "fakultas", "semester", "tahun_akademik", "angkatan", "keperluan", "tempat_lahir", "tanggal_lahir", "alamat", "ipk", "institusi"];

export async function isiTemplate(conn: PoolConnection, pengajuanId: number) {
  const [[d]] = await conn.query<RowDataPacket[]>(
    `SELECT ps.keperluan, js.template, js.kode, m.nama, m.nim, CONCAT(p.jenjang, ' ', p.nama) AS prodi, f.nama AS fakultas, m.semester,
            m.angkatan, m.tempat_lahir, m.tanggal_lahir, COALESCE(m.alamat_domisili, m.alamat_ktp) AS alamat, m.ipk,
            (SELECT CONCAT(periode, ' ', tahun) FROM tahun_akademik WHERE aktif = 1) AS tahun_akademik,
            (SELECT nilai FROM pengaturan WHERE kunci = 'nama_institusi') AS institusi
       FROM pengajuan_surat ps JOIN jenis_surat js ON js.id = ps.jenis_surat_id JOIN mahasiswa m ON m.id = ps.mahasiswa_id
       JOIN prodi p ON p.id = m.prodi_id JOIN fakultas f ON f.id = p.fakultas_id WHERE ps.id = ?`,
    [pengajuanId],
  );
  const data: Record<string, string> = {
    ...Object.fromEntries(PENANDA.map((k) => [k, d[k] === null || d[k] === undefined ? "-" : String(d[k])])),
    tanggal_lahir: d.tanggal_lahir ? formatTanggalPanjang(d.tanggal_lahir) : "-",
  };
  return { kode: String(d.kode), isi: String(d.template).replace(/\{\{(\w+)\}\}/g, (_, k: string) => data[k] ?? `{{${k}}}`) };
}

const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** Nomor surat: urut/kode/BAAK/bulan romawi/tahun, urutan per tahun. */
export async function nomorSurat(conn: PoolConnection, kode: string) {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
  const [[r]] = await conn.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n FROM pengajuan_surat WHERE nomor_surat IS NOT NULL AND YEAR(selesai_at) = ? FOR UPDATE",
    [now.getFullYear()],
  );
  return `${String(Number(r.n) + 1).padStart(3, "0")}/${kode}/BAAK/${ROMAWI[now.getMonth()]}/${now.getFullYear()}`;
}

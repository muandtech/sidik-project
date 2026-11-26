import "server-only";
import bcrypt from "bcryptjs";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi } from "@/lib/aksi";
import { query } from "@/lib/db";

// Definisi data master (SD-S2-05/06) untuk mesin CRUD bersama: kolom form, kolom tabel, dan kaitan akun login.

export type Opsi = { value: string; label: string };

export type FieldMaster = {
  name: string;
  label: string;
  type: "text" | "number" | "email" | "select";
  required?: boolean;
  max?: number;
  min?: number;
  opsi?: Opsi[] | (() => Promise<Opsi[]>);
  bantuan?: string;
};

export type NilaiData = Record<string, string | number | null>;

export type KolomMaster = { key: string; label: string; kanan?: boolean };

export type EntitasMaster = {
  tabel: string;
  judul: string;
  fields: FieldMaster[];
  kolom: KolomMaster[];
  /** SELECT untuk daftar; harus menghasilkan kolom `id`, `aktif`, dan key di `kolom`. */
  daftarSql: string;
  /** Kolom yang dicari oleh ?q=. */
  cari?: string[];
  /** Dipanggil sebelum INSERT di dalam transaksi; kolom yang dikembalikan ikut disimpan (mis. user_id akun baru). */
  sebelumTambah?: (conn: PoolConnection, data: NilaiData) => Promise<NilaiData>;
  /** Catatan tambahan pada pesan sukses saat menambah data. */
  catatanTambah?: string;
  setelahUbah?: (conn: PoolConnection, id: number, data: NilaiData) => Promise<void>;
};

const opsiQuery = (sql: string) => async () => query<Opsi>(sql);

const opsiFakultas = opsiQuery("SELECT id AS value, CONCAT(kode, ' — ', nama) AS label FROM fakultas WHERE aktif = 1 ORDER BY kode");
const opsiProdi = opsiQuery("SELECT id AS value, CONCAT(jenjang, ' ', nama) AS label FROM prodi WHERE aktif = 1 ORDER BY nama");
const opsiDosen = opsiQuery("SELECT id AS value, CONCAT(nama, ' (', nidn, ')') AS label FROM dosen WHERE aktif = 1 ORDER BY nama");
const opsiKurikulum = opsiQuery(
  "SELECT k.id AS value, CONCAT(k.kode, ' — ', p.nama) AS label FROM kurikulum k JOIN prodi p ON p.id = k.prodi_id WHERE k.aktif = 1 ORDER BY k.kode",
);

/**
 * Membuat akun login untuk mahasiswa/dosen baru. Password awal = NIM/NIDN; pengguna diminta menggantinya
 * (password_diubah_at masih NULL). Username/email yang sudah dipakai akun lain ditolak.
 */
export async function buatAkun(
  conn: PoolConnection,
  { username, email, role, nama }: { username: string; email: string; role: "mahasiswa" | "dosen"; nama: string },
) {
  const [[ada]] = await conn.query<RowDataPacket[]>("SELECT id FROM users WHERE username = ? OR email = ?", [username, email]);
  if (ada) throw new GagalAksi(`Username ${username} atau email ${email} sudah dipakai akun lain.`);
  const [hasil] = await conn.execute<ResultSetHeader>(
    "INSERT INTO users (username, email, password_hash, role, nama) VALUES (?, ?, ?, ?, ?)",
    [username, email, await bcrypt.hash(username, 10), role, nama],
  );
  return hasil.insertId;
}

export const MASTER = {
  fakultas: {
    tabel: "fakultas",
    judul: "Fakultas",
    fields: [
      { name: "kode", label: "Kode", type: "text", required: true, max: 10 },
      { name: "nama", label: "Nama fakultas", type: "text", required: true, max: 120 },
    ],
    kolom: [
      { key: "kode", label: "Kode" },
      { key: "nama", label: "Nama" },
      { key: "jumlah_prodi", label: "Prodi", kanan: true },
    ],
    daftarSql: `SELECT f.id, f.kode, f.nama, f.aktif, (SELECT COUNT(*) FROM prodi p WHERE p.fakultas_id = f.id) AS jumlah_prodi
                  FROM fakultas f`,
    cari: ["f.kode", "f.nama"],
  },
  prodi: {
    tabel: "prodi",
    judul: "Program Studi",
    fields: [
      { name: "fakultas_id", label: "Fakultas", type: "select", required: true, opsi: opsiFakultas },
      { name: "kode", label: "Kode", type: "text", required: true, max: 10 },
      { name: "nama", label: "Nama prodi", type: "text", required: true, max: 120 },
      {
        name: "jenjang",
        label: "Jenjang",
        type: "select",
        required: true,
        opsi: ["D3", "S1", "S2", "S3"].map((j) => ({ value: j, label: j })),
      },
      { name: "akreditasi", label: "Akreditasi", type: "text", max: 20 },
      { name: "kaprodi_id", label: "Kaprodi", type: "select", opsi: opsiDosen, bantuan: "Lingkup validasi nilai Kaprodi" },
    ],
    kolom: [
      { key: "kode", label: "Kode" },
      { key: "nama_lengkap", label: "Program Studi" },
      { key: "fakultas", label: "Fakultas" },
      { key: "akreditasi", label: "Akreditasi" },
      { key: "kaprodi", label: "Kaprodi" },
      { key: "jumlah_mhs", label: "Mhs Aktif", kanan: true },
    ],
    daftarSql: `SELECT p.id, p.kode, CONCAT(p.jenjang, ' ', p.nama) AS nama_lengkap, f.kode AS fakultas, p.akreditasi,
                       d.nama AS kaprodi, p.aktif,
                       (SELECT COUNT(*) FROM mahasiswa m WHERE m.prodi_id = p.id AND m.status_akademik = 'aktif') AS jumlah_mhs
                  FROM prodi p JOIN fakultas f ON f.id = p.fakultas_id LEFT JOIN dosen d ON d.id = p.kaprodi_id`,
    cari: ["p.kode", "p.nama"],
    // Kaprodi otomatis mendapat role tambahan "kaprodi".
    setelahUbah: async (conn, _id, data) => {
      if (data.kaprodi_id) {
        await conn.execute(
          "INSERT IGNORE INTO user_role (user_id, role) SELECT user_id, 'kaprodi' FROM dosen WHERE id = ? AND user_id IS NOT NULL",
          [data.kaprodi_id],
        );
      }
    },
  },
  kurikulum: {
    tabel: "kurikulum",
    judul: "Kurikulum",
    fields: [
      { name: "prodi_id", label: "Program studi", type: "select", required: true, opsi: opsiProdi },
      { name: "kode", label: "Kode", type: "text", required: true, max: 20 },
      { name: "nama", label: "Nama kurikulum", type: "text", required: true, max: 120 },
      { name: "angkatan_mulai", label: "Berlaku mulai angkatan", type: "number", required: true, min: 2000, max: 2100 },
    ],
    kolom: [
      { key: "kode", label: "Kode" },
      { key: "nama", label: "Nama" },
      { key: "prodi", label: "Prodi" },
      { key: "angkatan_mulai", label: "Mulai Angkatan" },
      { key: "jumlah_mk", label: "MK", kanan: true },
      { key: "total_sks", label: "SKS", kanan: true },
    ],
    daftarSql: `SELECT k.id, k.kode, k.nama, p.nama AS prodi, k.angkatan_mulai, k.aktif,
                       (SELECT COUNT(*) FROM mata_kuliah mk WHERE mk.kurikulum_id = k.id AND mk.aktif = 1) AS jumlah_mk,
                       (SELECT COALESCE(SUM(sks),0) FROM mata_kuliah mk WHERE mk.kurikulum_id = k.id AND mk.aktif = 1) AS total_sks
                  FROM kurikulum k JOIN prodi p ON p.id = k.prodi_id`,
    cari: ["k.kode", "k.nama"],
  },
  "mata-kuliah": {
    tabel: "mata_kuliah",
    judul: "Mata Kuliah",
    fields: [
      { name: "kurikulum_id", label: "Kurikulum", type: "select", required: true, opsi: opsiKurikulum },
      { name: "kode", label: "Kode MK", type: "text", required: true, max: 15 },
      { name: "nama", label: "Nama mata kuliah", type: "text", required: true, max: 120 },
      { name: "sks", label: "SKS", type: "number", required: true, min: 1, max: 24 },
      { name: "semester", label: "Semester", type: "number", required: true, min: 1, max: 14 },
      {
        name: "jenis",
        label: "Jenis",
        type: "select",
        required: true,
        opsi: [
          { value: "wajib", label: "Wajib" },
          { value: "pilihan", label: "Pilihan" },
        ],
      },
    ],
    kolom: [
      { key: "kode", label: "Kode" },
      { key: "nama", label: "Mata Kuliah" },
      { key: "kurikulum", label: "Kurikulum" },
      { key: "sks", label: "SKS", kanan: true },
      { key: "semester", label: "Smt", kanan: true },
      { key: "jenis", label: "Jenis" },
      { key: "prasyarat", label: "Prasyarat" },
    ],
    daftarSql: `SELECT mk.id, mk.kode, mk.nama, ku.kode AS kurikulum, mk.sks, mk.semester, mk.jenis, mk.aktif,
                       (SELECT GROUP_CONCAT(CONCAT(r.kode, ' (min ', ps.nilai_min, ')') SEPARATOR ', ')
                          FROM prasyarat_mk ps JOIN mata_kuliah r ON r.id = ps.prasyarat_mk_id WHERE ps.mk_id = mk.id) AS prasyarat
                  FROM mata_kuliah mk JOIN kurikulum ku ON ku.id = mk.kurikulum_id`,
    cari: ["mk.kode", "mk.nama", "ku.kode"],
  },
  ruang: {
    tabel: "ruang",
    judul: "Ruang",
    fields: [
      { name: "kode", label: "Kode", type: "text", required: true, max: 20 },
      { name: "nama", label: "Nama ruang", type: "text", required: true, max: 80 },
      { name: "kapasitas", label: "Kapasitas", type: "number", required: true, min: 1, max: 2000 },
    ],
    kolom: [
      { key: "kode", label: "Kode" },
      { key: "nama", label: "Nama" },
      { key: "kapasitas", label: "Kapasitas", kanan: true },
    ],
    daftarSql: "SELECT r.id, r.kode, r.nama, r.kapasitas, r.aktif FROM ruang r",
    cari: ["r.kode", "r.nama"],
  },
  dosen: {
    tabel: "dosen",
    judul: "Dosen",
    fields: [
      { name: "nidn", label: "NIDN", type: "text", required: true, max: 20 },
      { name: "nama", label: "Nama lengkap & gelar", type: "text", required: true, max: 120 },
      { name: "prodi_id", label: "Homebase prodi", type: "select", opsi: opsiProdi },
      { name: "jabatan", label: "Jabatan fungsional", type: "text", max: 60 },
      { name: "email", label: "Email", type: "email", required: true, max: 120, bantuan: "Dipakai untuk login & reset password" },
      { name: "no_hp", label: "No. HP", type: "text", max: 20 },
    ],
    kolom: [
      { key: "nidn", label: "NIDN" },
      { key: "nama", label: "Nama" },
      { key: "prodi", label: "Homebase" },
      { key: "jabatan", label: "Jabatan" },
      { key: "bimbingan", label: "Bimbingan", kanan: true },
      { key: "akun", label: "Akun" },
    ],
    daftarSql: `SELECT d.id, d.nidn, d.nama, p.nama AS prodi, d.jabatan, d.aktif,
                       (SELECT COUNT(*) FROM mahasiswa m WHERE m.dosen_pa_id = d.id AND m.status_akademik = 'aktif') AS bimbingan,
                       IF(d.user_id IS NULL, 'Belum ada', 'Aktif') AS akun
                  FROM dosen d LEFT JOIN prodi p ON p.id = d.prodi_id`,
    cari: ["d.nidn", "d.nama"],
    sebelumTambah: async (conn, data) => ({
      user_id: await buatAkun(conn, { username: String(data.nidn), email: String(data.email), role: "dosen", nama: String(data.nama) }),
    }),
    catatanTambah: "Akun login dibuat (password awal = NIDN).",
  },
  mahasiswa: {
    tabel: "mahasiswa",
    judul: "Mahasiswa",
    fields: [
      { name: "nim", label: "NIM", type: "text", required: true, max: 20 },
      { name: "nama", label: "Nama lengkap", type: "text", required: true, max: 120 },
      { name: "prodi_id", label: "Program studi", type: "select", required: true, opsi: opsiProdi },
      { name: "angkatan", label: "Angkatan", type: "number", required: true, min: 2000, max: 2100 },
      { name: "semester", label: "Semester", type: "number", required: true, min: 1, max: 14 },
      { name: "dosen_pa_id", label: "Dosen PA", type: "select", opsi: opsiDosen },
      {
        name: "status_akademik",
        label: "Status",
        type: "select",
        required: true,
        opsi: ["aktif", "cuti", "nonaktif", "lulus", "keluar"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
      },
      {
        name: "jenis_kelamin",
        label: "Jenis kelamin",
        type: "select",
        opsi: [
          { value: "L", label: "Laki-laki" },
          { value: "P", label: "Perempuan" },
        ],
      },
      { name: "email_kampus", label: "Email", type: "email", required: true, max: 120, bantuan: "Dipakai untuk login & reset password" },
      { name: "no_hp", label: "No. HP", type: "text", max: 20 },
    ],
    kolom: [
      { key: "nim", label: "NIM" },
      { key: "nama", label: "Nama" },
      { key: "prodi", label: "Prodi" },
      { key: "angkatan", label: "Angkatan" },
      { key: "semester", label: "Smt", kanan: true },
      { key: "dosen_pa", label: "Dosen PA" },
      { key: "status_akademik", label: "Status" },
      { key: "ipk", label: "IPK", kanan: true },
    ],
    // Mahasiswa tidak dinonaktifkan lewat kolom aktif, melainkan status akademik.
    daftarSql: `SELECT m.id, m.nim, m.nama, p.nama AS prodi, m.angkatan, m.semester, d.nama AS dosen_pa, m.status_akademik,
                       m.ipk, 1 AS aktif
                  FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id LEFT JOIN dosen d ON d.id = m.dosen_pa_id`,
    cari: ["m.nim", "m.nama"],
    sebelumTambah: async (conn, data) => ({
      user_id: await buatAkun(conn, {
        username: String(data.nim),
        email: String(data.email_kampus),
        role: "mahasiswa",
        nama: String(data.nama),
      }),
    }),
    catatanTambah: "Akun login dibuat (password awal = NIM).",
  },
} satisfies Record<string, EntitasMaster>;

export type JenisMaster = keyof typeof MASTER;

export async function resolveOpsi(field: FieldMaster) {
  if (!field.opsi) return [];
  return typeof field.opsi === "function" ? field.opsi() : field.opsi;
}

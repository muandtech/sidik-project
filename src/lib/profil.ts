// Dipakai server action dan halaman.

/** Kolom identitas yang hanya boleh berubah lewat verifikasi BAAK (FR-POR-11). */
export const KOLOM_IDENTITAS = {
  nama: "Nama lengkap",
  tempat_lahir: "Tempat lahir",
  tanggal_lahir: "Tanggal lahir",
  jenis_kelamin: "Jenis kelamin (L/P)",
  agama: "Agama",
  kewarganegaraan: "Kewarganegaraan",
  alamat_ktp: "Alamat sesuai KTP",
} as const;

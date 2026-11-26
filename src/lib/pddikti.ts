import "server-only";
import { query } from "@/lib/db";
import { getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";

// Ekspor data format Neo Feeder PDDikti (FR-AK-19). Kolom mengikuti nama field Web Service Feeder.

export const JENIS_PDDIKTI = {
  mahasiswa: "Biodata Mahasiswa",
  kelas: "Kelas Kuliah",
  peserta: "Peserta Kelas (KRS)",
  nilai: "Nilai Perkuliahan",
  akm: "Aktivitas Kuliah Mahasiswa (AKM)",
} as const;
export type JenisPddikti = keyof typeof JENIS_PDDIKTI;

type Hasil = { header: string[]; baris: (string | number | null)[][]; errors: { baris: number; data: string; pesan: string }[] };

const STATUS_FEEDER: Record<string, string> = { aktif: "A", cuti: "C", nonaktif: "N", lulus: "L", keluar: "K" };

export async function siapkanEkspor(jenis: JenisPddikti, ta: { id: number; kode: string }): Promise<Hasil> {
  const errors: Hasil["errors"] = [];
  const wajib = (i: number, data: string, nilai: unknown, label: string) => {
    if (nilai === null || nilai === undefined || nilai === "") errors.push({ baris: i + 1, data, pesan: `${label} kosong` });
  };

  if (jenis === "mahasiswa") {
    const rows = await query<Record<string, string | null>>(
      `SELECT m.nim, m.nama, m.tempat_lahir, DATE_FORMAT(m.tanggal_lahir, '%Y-%m-%d') AS tanggal_lahir, m.jenis_kelamin, m.agama,
              o.nama_ibu, p.kode AS kode_prodi, m.angkatan, m.email_kampus AS email, m.no_hp AS handphone, m.status_akademik
         FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id LEFT JOIN orang_tua_wali o ON o.mahasiswa_id = m.id ORDER BY m.nim`,
    );
    rows.forEach((r, i) => {
      for (const [k, l] of [["tempat_lahir", "Tempat lahir"], ["tanggal_lahir", "Tanggal lahir"], ["jenis_kelamin", "Jenis kelamin"], ["agama", "Agama"], ["nama_ibu", "Nama ibu kandung"]] as const) wajib(i, String(r.nim), r[k], l);
    });
    return {
      header: ["nim", "nama_mahasiswa", "tempat_lahir", "tanggal_lahir", "jenis_kelamin", "id_agama", "nama_ibu_kandung", "kode_prodi", "id_periode_masuk", "email", "handphone", "id_status_mahasiswa"],
      baris: rows.map((r) => [r.nim, r.nama, r.tempat_lahir, r.tanggal_lahir, r.jenis_kelamin, r.agama, r.nama_ibu, r.kode_prodi, `${r.angkatan}1`, r.email, r.handphone, STATUS_FEEDER[String(r.status_akademik)] ?? "A"]),
      errors,
    };
  }
  if (jenis === "kelas") {
    const rows = await query<Record<string, string | number | null>>(
      `SELECT p.kode AS kode_prodi, mk.kode AS kode_mk, mk.nama AS nama_mk, kl.nama AS nama_kelas, mk.sks, d.nidn
         FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id JOIN prodi p ON p.id = ku.prodi_id
         LEFT JOIN dosen d ON d.id = kl.dosen_id WHERE kl.tahun_akademik_id = ? AND kl.dipublikasi = 1 ORDER BY mk.kode, kl.nama`,
      [ta.id],
    );
    rows.forEach((r, i) => wajib(i, `${r.kode_mk}-${r.nama_kelas}`, r.nidn, "NIDN dosen pengampu"));
    return { header: ["id_semester", "kode_prodi", "kode_mata_kuliah", "nama_mata_kuliah", "nama_kelas_kuliah", "sks_mk", "nidn_pengajar"], baris: rows.map((r) => [ta.kode, r.kode_prodi, r.kode_mk, r.nama_mk, r.nama_kelas, r.sks, r.nidn]), errors };
  }
  if (jenis === "peserta" || jenis === "nilai") {
    const rows = await query<Record<string, string | number | null>>(
      `SELECT m.nim, mk.kode AS kode_mk, kl.nama AS nama_kelas, n.nilai_angka, n.nilai_huruf, n.bobot, n.status
         FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id JOIN kelas kl ON kl.id = kd.kelas_id
         JOIN mata_kuliah mk ON mk.id = kl.mk_id LEFT JOIN nilai n ON n.krs_detail_id = kd.id
        WHERE k.tahun_akademik_id = ? AND k.status = 'disetujui' ORDER BY m.nim, mk.kode`,
      [ta.id],
    );
    if (jenis === "peserta") return { header: ["id_semester", "nim", "kode_mata_kuliah", "nama_kelas_kuliah"], baris: rows.map((r) => [ta.kode, r.nim, r.kode_mk, r.nama_kelas]), errors };
    rows.forEach((r, i) => {
      if (r.status !== "dipublikasi") errors.push({ baris: i + 1, data: `${r.nim} ${r.kode_mk}`, pesan: "Nilai belum dipublikasi" });
    });
    return {
      header: ["id_semester", "nim", "kode_mata_kuliah", "nama_kelas_kuliah", "nilai_angka", "nilai_huruf", "nilai_indeks"],
      baris: rows.filter((r) => r.status === "dipublikasi").map((r) => [ta.kode, r.nim, r.kode_mk, r.nama_kelas, r.nilai_angka, r.nilai_huruf, r.bobot]),
      errors,
    };
  }
  // AKM: IPS, IPK, SKS semester & total per mahasiswa pada semester tersebut.
  const mhs = await query<{ id: number; nim: string; status_akademik: string }>("SELECT id, nim, status_akademik FROM mahasiswa WHERE status_akademik IN ('aktif','cuti') ORDER BY nim");
  const skala = await getSkalaNilai();
  const baris: Hasil["baris"] = [];
  for (const [i, m] of mhs.entries()) {
    const riwayat = (await getRiwayatNilai(m.id)).filter((n) => n.ta_kode <= ta.kode);
    const { perSemester, ipk, sksLulus } = hitungIndeks(riwayat, skala);
    const smt = perSemester.find((s) => s.ta_kode === ta.kode);
    if (m.status_akademik === "aktif" && !smt) errors.push({ baris: i + 1, data: m.nim, pesan: "Tidak ada KRS disetujui pada semester ini" });
    baris.push([ta.kode, m.nim, STATUS_FEEDER[m.status_akademik], smt?.ips ?? 0, ipk ?? 0, smt?.sks ?? 0, sksLulus]);
  }
  return { header: ["id_semester", "nim", "id_status_mahasiswa", "ips", "ipk", "sks_semester", "total_sks"], baris, errors };
}

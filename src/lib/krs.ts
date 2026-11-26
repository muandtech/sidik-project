import "server-only";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import {
  dalamPeriode,
  getRiwayatNilai,
  getSkalaNilai,
  hitungIndeks,
  maksSksDariIps,
  type TahunAkademik,
} from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { getPengaturan } from "@/lib/konfigurasi";

// Aturan KRS: BR-SD-01 (satu KRS per TA), 02 (status bayar), 03 (batas SKS), 04 (prasyarat), 05 (tambah/batal).
// Pengisian awal disetujui Dosen PA; perubahan KRS yang sudah disetujui diajukan terpisah dan disetujui Kaprodi.

export type StatusKrs = "draf" | "diajukan" | "disetujui" | "ditolak";

export type Krs = {
  id: number;
  status: StatusKrs;
  semester_ke: number;
  maks_sks: number;
  ips_acuan: string | null;
  catatan_pa: string | null;
  diajukan_at: string | null;
  diproses_at: string | null;
  diproses_oleh_nama: string | null;
};

export type MhsKrs = {
  id: number;
  user_id: number;
  nim: string;
  nama: string;
  prodi_id: number;
  angkatan: number;
  semester: number;
  status_akademik: string;
  boleh_krs: number;
  dosen_pa_id: number | null;
};

export function getMhsKrs(mahasiswaId: number) {
  return queryOne<MhsKrs>(
    `SELECT id, user_id, nim, nama, prodi_id, angkatan, semester, status_akademik, boleh_krs, dosen_pa_id
       FROM mahasiswa WHERE id = ?`,
    [mahasiswaId],
  );
}

export function getKrs(mahasiswaId: number, taId: number) {
  return queryOne<Krs>(
    `SELECT k.id, k.status, k.semester_ke, k.maks_sks, k.ips_acuan, k.catatan_pa, k.diajukan_at, k.diproses_at,
            COALESCE(u.nama, d.nama, u.username) AS diproses_oleh_nama
       FROM krs k LEFT JOIN users u ON u.id = k.diproses_oleh LEFT JOIN dosen d ON d.user_id = u.id
      WHERE k.mahasiswa_id = ? AND k.tahun_akademik_id = ?`,
    [mahasiswaId, taId],
  );
}

export type Penawaran = {
  kelas_id: number;
  mk_id: number;
  kode: string;
  nama: string;
  sks: number;
  semester: number;
  jenis: "wajib" | "pilihan";
  kelas: string;
  dosen: string | null;
  kuota: number;
  terisi: number;
  jadwal: { hari: number; mulai: string; selesai: string; ruang: string | null }[];
  /** null = prasyarat terpenuhi; selain itu alasan. */
  prasyarat: string | null;
  sudahLulus: boolean;
};

/** Kurikulum yang berlaku untuk angkatan mahasiswa: kurikulum aktif prodi dengan angkatan_mulai terbesar ≤ angkatan. */
async function kurikulumBerlaku(prodiId: number, angkatan: number) {
  const k = await queryOne<{ id: number }>(
    `SELECT id FROM kurikulum WHERE prodi_id = ? AND aktif = 1
      ORDER BY angkatan_mulai <= ? DESC, IF(angkatan_mulai <= ?, angkatan_mulai, -angkatan_mulai) DESC LIMIT 1`,
    [prodiId, angkatan, angkatan],
  );
  return k?.id ?? 0;
}

/** Penawaran kelas terpublikasi sesuai kurikulum mahasiswa, beserta status prasyarat & kelulusan. */
export async function getPenawaran(mhs: MhsKrs, ta: TahunAkademik): Promise<Penawaran[]> {
  const kurikulumId = await kurikulumBerlaku(mhs.prodi_id, mhs.angkatan);
  const kelas = await query<Omit<Penawaran, "jadwal" | "prasyarat" | "sudahLulus">>(
    `SELECT kl.id AS kelas_id, mk.id AS mk_id, mk.kode, mk.nama, mk.sks, mk.semester, mk.jenis, kl.nama AS kelas,
            d.nama AS dosen, kl.kuota, kl.terisi
       FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id LEFT JOIN dosen d ON d.id = kl.dosen_id
      WHERE kl.tahun_akademik_id = ? AND kl.dipublikasi = 1 AND mk.kurikulum_id = ? AND mk.aktif = 1
      ORDER BY mk.semester, mk.kode, kl.nama`,
    [ta.id, kurikulumId],
  );
  if (kelas.length === 0) return [];
  const [jadwal, prasyarat, riwayat, skala] = await Promise.all([
    query<{ kelas_id: number; hari: number; mulai: string; selesai: string; ruang: string | null }>(
      `SELECT j.kelas_id, j.hari, TIME_FORMAT(j.jam_mulai, '%H:%i') AS mulai, TIME_FORMAT(j.jam_selesai, '%H:%i') AS selesai,
              r.nama AS ruang
         FROM jadwal_kelas j LEFT JOIN ruang r ON r.id = j.ruang_id WHERE j.kelas_id IN (?) ORDER BY j.hari, j.jam_mulai`,
      [kelas.map((k) => k.kelas_id)],
    ),
    query<{ mk_id: number; kode: string; nilai_min: string }>(
      `SELECT ps.mk_id, r.kode, ps.nilai_min FROM prasyarat_mk ps JOIN mata_kuliah r ON r.id = ps.prasyarat_mk_id
        WHERE ps.mk_id IN (?)`,
      [[...new Set(kelas.map((k) => k.mk_id))]],
    ),
    getRiwayatNilai(mhs.id),
    getSkalaNilai(),
  ]);
  const { terbaik } = hitungIndeks(riwayat.filter((n) => n.tahun_akademik_id !== ta.id), skala);
  const bobotHuruf = new Map(skala.map((s) => [s.huruf, Number(s.bobot)]));
  const lulus = new Set(skala.filter((s) => s.lulus).map((s) => s.huruf));

  return kelas.map((k) => {
    const kurang = prasyarat
      .filter((p) => p.mk_id === k.mk_id)
      .filter((p) => {
        const n = terbaik.get(p.kode);
        return !n || Number(n.bobot) < (bobotHuruf.get(p.nilai_min) ?? 0);
      })
      .map((p) => `${p.kode} (min. ${p.nilai_min})`);
    const nilaiMk = terbaik.get(k.kode);
    return {
      ...k,
      jadwal: jadwal.filter((j) => j.kelas_id === k.kelas_id),
      prasyarat: kurang.length ? `Prasyarat belum lulus: ${kurang.join(", ")}` : null,
      sudahLulus: Boolean(nilaiMk?.nilai_huruf && lulus.has(nilaiMk.nilai_huruf)),
    };
  });
}

/** Batas SKS: semester 1 mengikuti paket; selainnya dari IPS semester terakhir (BR-SD-03). */
export async function hitungMaksSks(mhs: MhsKrs, ta: TahunAkademik, semesterKe: number) {
  if (semesterKe <= 1) {
    return { maks: Number((await getPengaturan()).krs_sks_paket_semester1) || 20, ips: null as number | null };
  }
  const riwayat = (await getRiwayatNilai(mhs.id)).filter((n) => n.ta_kode < ta.kode);
  const { perSemester } = hitungIndeks(riwayat, await getSkalaNilai());
  const ips = perSemester.filter((s) => s.ips !== null).at(-1)?.ips ?? null;
  return { maks: ips === null ? Number((await getPengaturan()).krs_sks_paket_semester1) || 20 : await maksSksDariIps(ips), ips };
}

export type Perubahan = {
  id: number;
  status: "diajukan" | "disetujui" | "ditolak" | "ditarik";
  catatan: string | null;
  diajukan_at: string;
  diproses_at: string | null;
  diproses_oleh_nama: string | null;
};

/** Pengajuan tambah/batal terakhir untuk satu KRS. */
export function getPerubahanTerakhir(krsId: number) {
  return queryOne<Perubahan>(
    `SELECT p.id, p.status, p.catatan, p.diajukan_at, p.diproses_at, COALESCE(u.nama, d.nama, u.username) AS diproses_oleh_nama
       FROM krs_perubahan p LEFT JOIN users u ON u.id = p.diproses_oleh LEFT JOIN dosen d ON d.user_id = u.id
      WHERE p.krs_id = ? ORDER BY p.id DESC LIMIT 1`,
    [krsId],
  );
}

export type Kelayakan = { boleh: boolean; mode: "isi" | "perubahan" | null; alasan: string[] };

/**
 * Apakah mahasiswa boleh mengubah KRS sekarang: status aktif, flag bayar (BR-SD-02), dan periode (BR-SD-05).
 * KRS belum disetujui hanya dapat diisi pada periode KRS; KRS disetujui hanya dapat diubah pada masa tambah/batal.
 */
export function cekKelayakan(mhs: MhsKrs, ta: TahunAkademik | null, krs: Krs | null, perubahan: Perubahan | null): Kelayakan {
  const alasan: string[] = [];
  if (!ta) return { boleh: false, mode: null, alasan: ["Belum ada semester aktif."] };
  if (mhs.status_akademik !== "aktif") alasan.push(`Status akademik Anda ${mhs.status_akademik}; KRS hanya untuk mahasiswa aktif.`);
  if (!mhs.boleh_krs) {
    alasan.push("KRS terkunci karena tagihan UKT semester berjalan belum Lunas/memenuhi cicilan minimal atau dispensasi.");
  }
  let mode: Kelayakan["mode"] = null;
  if (krs?.status === "disetujui") {
    if (dalamPeriode(ta, "perubahan")) mode = "perubahan";
    else alasan.push("KRS sudah disetujui. Perubahan hanya dapat dilakukan pada masa tambah/batal yang dibuka BAAK.");
    if (perubahan?.status === "diajukan") {
      alasan.push("Perubahan KRS sedang menunggu persetujuan Kaprodi. Tarik pengajuan bila ingin mengubah.");
    }
  } else {
    if (dalamPeriode(ta, "krs")) mode = "isi";
    else alasan.push("Pengisian KRS belum dibuka atau sudah ditutup. Hubungi BAAK.");
    if (krs?.status === "diajukan") alasan.push("KRS sedang menunggu persetujuan Dosen PA. Tarik pengajuan bila ingin mengubah.");
  }
  return { boleh: alasan.length === 0, mode, alasan };
}

/**
 * Jumlah kursi terpakai kelas `kl`: KRS diajukan/disetujui ditambah kelas baru pada pengajuan perubahan yang
 * masih menunggu. Dengan `kecualiKrs`, dua parameter `?` diisi id KRS yang tidak ikut dihitung.
 */
export function sqlKursiTerpakai(kecualiKrs = false) {
  return `((SELECT COUNT(*) FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id
              WHERE kd.kelas_id = kl.id AND k.status IN ('diajukan','disetujui') ${kecualiKrs ? "AND k.id <> ?" : ""})
         + (SELECT COUNT(*) FROM krs_perubahan_detail pd JOIN krs_perubahan p ON p.id = pd.perubahan_id
              WHERE pd.kelas_id = kl.id AND p.status = 'diajukan' ${kecualiKrs ? "AND p.krs_id <> ?" : ""}
                AND NOT EXISTS (SELECT 1 FROM krs_detail x WHERE x.krs_id = p.krs_id AND x.kelas_id = pd.kelas_id)))`;
}

/** Menghitung ulang kursi terisi kelas (kuota dikunci saat KRS atau perubahannya diajukan). */
export async function hitungUlangTerisi(conn: PoolConnection, kelasIds: number[]) {
  if (kelasIds.length === 0) return;
  await conn.query(`UPDATE kelas kl SET terisi = ${sqlKursiTerpakai()} WHERE kl.id IN (?)`, [[...new Set(kelasIds)]]);
}

export async function kelasPerubahan(conn: PoolConnection, perubahanId: number) {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT kelas_id FROM krs_perubahan_detail WHERE perubahan_id = ?", [perubahanId]);
  return rows.map((r) => Number(r.kelas_id));
}

export async function kelasKrs(conn: PoolConnection, krsId: number) {
  const [rows] = await conn.query<RowDataPacket[]>("SELECT kelas_id FROM krs_detail WHERE krs_id = ?", [krsId]);
  return rows.map((r) => Number(r.kelas_id));
}

export { cariBentrok } from "@/lib/krs-bersama";

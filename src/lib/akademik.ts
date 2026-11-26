import "server-only";
import { cache } from "react";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { query, queryOne } from "@/lib/db";
import { tanggalHariIniWib } from "@/lib/format";

// Query & aturan inti SIAKAD: tahun akademik, periode, konversi nilai, IPS/IPK, KHS, jadwal.

export type TahunAkademik = {
  id: number;
  kode: string;
  tahun: string;
  periode: "Ganjil" | "Genap";
  aktif: number;
  krs_mulai: string | null;
  krs_selesai: string | null;
  perubahan_mulai: string | null;
  perubahan_selesai: string | null;
  kuliah_mulai: string | null;
  kuliah_selesai: string | null;
  uts_mulai: string | null;
  uts_selesai: string | null;
  uas_mulai: string | null;
  uas_selesai: string | null;
  nilai_mulai: string | null;
  nilai_selesai: string | null;
};

export const PERIODE = {
  krs: { label: "Pengisian KRS", mulai: "krs_mulai", selesai: "krs_selesai" },
  perubahan: { label: "Tambah/Batal KRS", mulai: "perubahan_mulai", selesai: "perubahan_selesai" },
  kuliah: { label: "Perkuliahan", mulai: "kuliah_mulai", selesai: "kuliah_selesai" },
  uts: { label: "UTS", mulai: "uts_mulai", selesai: "uts_selesai" },
  uas: { label: "UAS", mulai: "uas_mulai", selesai: "uas_selesai" },
  nilai: { label: "Input Nilai", mulai: "nilai_mulai", selesai: "nilai_selesai" },
} as const;
export type JenisPeriode = keyof typeof PERIODE;

export const getTahunAktif = cache(() =>
  queryOne<TahunAkademik>("SELECT * FROM tahun_akademik WHERE aktif = 1 LIMIT 1"),
);

export function getDaftarTahunAkademik() {
  return query<TahunAkademik>("SELECT * FROM tahun_akademik ORDER BY kode DESC");
}

export function labelTA(ta: Pick<TahunAkademik, "tahun" | "periode">) {
  return `${ta.periode} ${ta.tahun}`;
}

/** true bila hari ini (WIB) berada di dalam periode; periode tanpa tanggal dianggap tertutup. */
export function dalamPeriode(ta: TahunAkademik | null, jenis: JenisPeriode, hariIni = tanggalHariIniWib()) {
  if (!ta) return false;
  const mulai = ta[PERIODE[jenis].mulai];
  const selesai = ta[PERIODE[jenis].selesai];
  return Boolean(mulai && selesai && mulai.slice(0, 10) <= hariIni && hariIni <= selesai.slice(0, 10));
}

export type Skala = { huruf: string; bobot: string; min_angka: string; lulus: number };

export const getSkalaNilai = cache(() =>
  query<Skala>("SELECT huruf, bobot, min_angka, lulus FROM skala_nilai ORDER BY min_angka DESC"),
);

/** FR-AK-14: nilai angka 0–100 → huruf & bobot menurut skala_nilai. */
export function konversiNilai(angka: number, skala: Skala[]) {
  const s = skala.find((x) => angka >= Number(x.min_angka)) ?? skala[skala.length - 1];
  return { huruf: s.huruf, bobot: Number(s.bobot) };
}

export function getAturanSks() {
  return query<{ ips_min: string; maks_sks: number }>("SELECT ips_min, maks_sks FROM aturan_sks ORDER BY ips_min DESC");
}

/** BR-SD-03: batas SKS dari IPS semester sebelumnya. */
export async function maksSksDariIps(ips: number) {
  const aturan = await getAturanSks();
  return (aturan.find((a) => ips >= Number(a.ips_min)) ?? aturan[aturan.length - 1])?.maks_sks ?? 18;
}

export type NilaiMhs = {
  krs_detail_id: number;
  tahun_akademik_id: number;
  ta_kode: string;
  ta_tahun: string;
  ta_periode: "Ganjil" | "Genap";
  semester_ke: number;
  mk_id: number;
  kode_mk: string;
  nama_mk: string;
  sks: number;
  kelas: string;
  dosen: string | null;
  nilai_angka: string | null;
  nilai_huruf: string | null;
  bobot: string | null;
  status: "draf" | "diajukan" | "divalidasi" | "dipublikasi" | null;
};

/** Seluruh mata kuliah yang pernah diambil (KRS disetujui) beserta nilainya, urut per semester. */
export function getRiwayatNilai(mahasiswaId: number) {
  return query<NilaiMhs>(
    `SELECT kd.id AS krs_detail_id, ta.id AS tahun_akademik_id, ta.kode AS ta_kode, ta.tahun AS ta_tahun,
            ta.periode AS ta_periode, k.semester_ke, mk.id AS mk_id, mk.kode AS kode_mk, mk.nama AS nama_mk, mk.sks,
            kl.nama AS kelas, d.nama AS dosen, n.nilai_angka, n.nilai_huruf, n.bobot, n.status
       FROM krs k
       JOIN tahun_akademik ta ON ta.id = k.tahun_akademik_id
       JOIN krs_detail kd ON kd.krs_id = k.id
       JOIN kelas kl ON kl.id = kd.kelas_id
       JOIN mata_kuliah mk ON mk.id = kl.mk_id
       LEFT JOIN dosen d ON d.id = kl.dosen_id
       LEFT JOIN nilai n ON n.krs_detail_id = kd.id
      WHERE k.mahasiswa_id = ? AND k.status = 'disetujui'
      ORDER BY ta.kode, mk.semester, mk.kode`,
    [mahasiswaId],
  );
}

export type RingkasanSemester = { ta_kode: string; label: string; semester_ke: number; sks: number; ips: number | null };

const terpublikasi = (n: NilaiMhs) => n.status === "dipublikasi" && n.bobot !== null;

/** IPS per semester, IPK, dan SKS lulus dari nilai terpublikasi (BR-SD-06). MK yang diulang memakai nilai terbaik. */
export function hitungIndeks(riwayat: NilaiMhs[], skala: Skala[]) {
  const lulusHuruf = new Set(skala.filter((s) => s.lulus).map((s) => s.huruf));
  const semester = new Map<string, RingkasanSemester & { mutu: number; sksNilai: number }>();
  for (const n of riwayat) {
    const s = semester.get(n.ta_kode) ?? {
      ta_kode: n.ta_kode,
      label: `${n.ta_periode} ${n.ta_tahun}`,
      semester_ke: n.semester_ke,
      sks: 0,
      ips: null,
      mutu: 0,
      sksNilai: 0,
    };
    s.sks += n.sks;
    if (terpublikasi(n)) {
      s.mutu += Number(n.bobot) * n.sks;
      s.sksNilai += n.sks;
    }
    semester.set(n.ta_kode, s);
  }
  const perSemester = [...semester.values()].map(({ mutu, sksNilai, ...s }) => ({
    ...s,
    ips: sksNilai > 0 ? Math.round((mutu / sksNilai) * 100) / 100 : null,
  }));

  // Nilai terbaik per kode mata kuliah untuk IPK.
  const terbaik = new Map<string, NilaiMhs>();
  for (const n of riwayat.filter(terpublikasi)) {
    const lama = terbaik.get(n.kode_mk);
    if (!lama || Number(n.bobot) > Number(lama.bobot)) terbaik.set(n.kode_mk, n);
  }
  let mutu = 0;
  let sks = 0;
  let sksLulus = 0;
  for (const n of terbaik.values()) {
    mutu += Number(n.bobot) * n.sks;
    sks += n.sks;
    if (n.nilai_huruf && lulusHuruf.has(n.nilai_huruf)) sksLulus += n.sks;
  }
  return { perSemester, ipk: sks > 0 ? Math.round((mutu / sks) * 100) / 100 : null, sksLulus, terbaik };
}

/** Menyimpan cache IPK & SKS lulus di tabel mahasiswa (dipanggil setelah publikasi/koreksi nilai). */
export async function perbaruiIndeksMahasiswa(conn: PoolConnection, mahasiswaIds: number[]) {
  const [skala] = await conn.query<(Skala & RowDataPacket)[]>(
    "SELECT huruf, bobot, min_angka, lulus FROM skala_nilai ORDER BY min_angka DESC",
  );
  for (const id of new Set(mahasiswaIds)) {
    const [riwayat] = await conn.query<(NilaiMhs & RowDataPacket)[]>(
      `SELECT ta.kode AS ta_kode, ta.tahun AS ta_tahun, ta.periode AS ta_periode, k.semester_ke, mk.kode AS kode_mk, mk.sks,
              n.nilai_huruf, n.bobot, n.status
         FROM krs k
         JOIN tahun_akademik ta ON ta.id = k.tahun_akademik_id
         JOIN krs_detail kd ON kd.krs_id = k.id
         JOIN kelas kl ON kl.id = kd.kelas_id
         JOIN mata_kuliah mk ON mk.id = kl.mk_id
         LEFT JOIN nilai n ON n.krs_detail_id = kd.id
        WHERE k.mahasiswa_id = ? AND k.status = 'disetujui'`,
      [id],
    );
    const { ipk, sksLulus } = hitungIndeks(riwayat, skala);
    await conn.execute("UPDATE mahasiswa SET ipk = ?, total_sks = ? WHERE id = ?", [ipk, sksLulus, id]);
  }
}

/** IPS semester terakhir sebelum tahun akademik tertentu (acuan batas SKS). */
export async function ipsSebelumnya(mahasiswaId: number, taKode: string) {
  const riwayat = (await getRiwayatNilai(mahasiswaId)).filter((n) => n.ta_kode < taKode);
  const { perSemester } = hitungIndeks(riwayat, await getSkalaNilai());
  return perSemester.filter((s) => s.ips !== null).at(-1)?.ips ?? null;
}

export type JadwalKelas = {
  jadwal_id: number;
  kelas_id: number;
  hari: number;
  jam_mulai: string;
  jam_selesai: string;
  ruang: string | null;
  kode_mk: string;
  nama_mk: string;
  sks: number;
  kelas: string;
  dosen: string | null;
};

const JADWAL_SELECT = `SELECT j.id AS jadwal_id, kl.id AS kelas_id, j.hari, j.jam_mulai, j.jam_selesai, r.nama AS ruang,
         mk.kode AS kode_mk, mk.nama AS nama_mk, mk.sks, kl.nama AS kelas, d.nama AS dosen
    FROM jadwal_kelas j
    JOIN kelas kl ON kl.id = j.kelas_id
    JOIN mata_kuliah mk ON mk.id = kl.mk_id
    LEFT JOIN ruang r ON r.id = j.ruang_id
    LEFT JOIN dosen d ON d.id = kl.dosen_id`;

/** Jadwal pribadi mahasiswa dari KRS (diajukan/disetujui) pada tahun akademik tertentu. */
export function getJadwalMahasiswa(mahasiswaId: number, taId: number, hari?: number) {
  return query<JadwalKelas>(
    `${JADWAL_SELECT}
       JOIN krs_detail kd ON kd.kelas_id = kl.id
       JOIN krs k ON k.id = kd.krs_id
      WHERE k.mahasiswa_id = ? AND k.tahun_akademik_id = ? AND k.status IN ('diajukan','disetujui')
        ${hari ? "AND j.hari = ?" : ""}
      ORDER BY j.hari, j.jam_mulai`,
    hari ? [mahasiswaId, taId, hari] : [mahasiswaId, taId],
  );
}

/** Jadwal mengajar dosen pada tahun akademik tertentu. */
export function getJadwalDosen(dosenId: number, taId: number, hari?: number) {
  return query<JadwalKelas>(
    `${JADWAL_SELECT}
      WHERE kl.dosen_id = ? AND kl.tahun_akademik_id = ? ${hari ? "AND j.hari = ?" : ""}
      ORDER BY j.hari, j.jam_mulai`,
    hari ? [dosenId, taId, hari] : [dosenId, taId],
  );
}

/** Jadwal seluruh kelas terpublikasi satu prodi (menu Jadwal Kuliah Prodi). */
export function getJadwalProdi(prodiId: number, taId: number) {
  return query<JadwalKelas & { semester: number }>(
    `${JADWAL_SELECT.replace("mk.sks,", "mk.sks, mk.semester,")}
       JOIN kurikulum ku ON ku.id = mk.kurikulum_id
      WHERE ku.prodi_id = ? AND kl.tahun_akademik_id = ? AND kl.dipublikasi = 1
      ORDER BY j.hari, j.jam_mulai`,
    [prodiId, taId],
  );
}

export const NAMA_HARI = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

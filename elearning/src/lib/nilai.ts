import "server-only";
import { query } from "@/lib/db";

// Rekap nilai kelas dengan bobot komponen (FR-EL-11, BR-EL-04).

export const KOMPONEN = ["tugas", "kuis", "presensi", "uts", "uas"] as const;
export type Komponen = (typeof KOMPONEN)[number];
export const LABEL_KOMPONEN: Record<Komponen, string> = { tugas: "Tugas", kuis: "Kuis", presensi: "Presensi", uts: "UTS", uas: "UAS" };

export type BarisRekap = {
  sidik_user_id: number;
  nim: string;
  nama: string;
  status: "aktif" | "nonaktif";
  komponen: Record<Komponen, number | null>;
  manual: Partial<Record<Komponen, boolean>>;
  akhir: number;
  hadir: number;
  totalPertemuan: number;
};

export async function getBobot(courseId: number) {
  const rows = await query<{ komponen: Komponen; bobot: number }>("SELECT komponen, bobot FROM komponen_nilai WHERE course_id = ?", [courseId]);
  const bobot = Object.fromEntries(KOMPONEN.map((k) => [k, 0])) as Record<Komponen, number>;
  for (const r of rows) bobot[r.komponen] = Number(r.bobot);
  return bobot;
}

/**
 * Nilai komponen per mahasiswa (0–100): tugas = rata-rata berbobot seluruh tugas (belum kumpul = 0);
 * kuis/UTS/UAS = rata-rata nilai terbaik tiap kuis sejenis; presensi = hadir ÷ pertemuan yang sudah dipresensi.
 * Nilai manual dosen menggantikan hasil otomatis komponen tersebut.
 */
export async function rekapKelas(courseId: number): Promise<{ baris: BarisRekap[]; bobot: Record<Komponen, number> }> {
  const [peserta, bobot, tugas, kuis, presensi, manual, pertemuanTerisi] = await Promise.all([
    query<{ sidik_user_id: number; nim: string; nama: string; status: "aktif" | "nonaktif" }>(
      "SELECT sidik_user_id, nim, nama, status FROM enrollment WHERE course_id = ? ORDER BY status = 'aktif' DESC, nim",
      [courseId],
    ),
    getBobot(courseId),
    query<{ sidik_user_id: number; nilai: string | null; bobot: number; tugas_id: number }>(
      `SELECT e.sidik_user_id, s.nilai, t.bobot, t.id AS tugas_id FROM tugas t JOIN enrollment e ON e.course_id = t.course_id
         LEFT JOIN submission s ON s.tugas_id = t.id AND s.sidik_user_id = e.sidik_user_id WHERE t.course_id = ?`,
      [courseId],
    ),
    query<{ sidik_user_id: number; jenis: "kuis" | "uts" | "uas"; kuis_id: number; nilai: string | null }>(
      `SELECT e.sidik_user_id, k.jenis, k.id AS kuis_id,
              (SELECT MAX(a.nilai) FROM attempt a WHERE a.kuis_id = k.id AND a.sidik_user_id = e.sidik_user_id AND a.status <> 'berlangsung') AS nilai
         FROM kuis k JOIN enrollment e ON e.course_id = k.course_id WHERE k.course_id = ? AND k.dipublikasi = 1`,
      [courseId],
    ),
    query<{ sidik_user_id: number; hadir: number }>(
      `SELECT pr.sidik_user_id, SUM(pr.status = 'hadir') AS hadir FROM presensi pr JOIN pertemuan p ON p.id = pr.pertemuan_id
        WHERE p.course_id = ? GROUP BY pr.sidik_user_id`,
      [courseId],
    ),
    query<{ sidik_user_id: number; komponen: Komponen; nilai: string }>("SELECT sidik_user_id, komponen, nilai FROM nilai_manual WHERE course_id = ?", [courseId]),
    query<{ n: number }>("SELECT COUNT(DISTINCT pr.pertemuan_id) AS n FROM presensi pr JOIN pertemuan p ON p.id = pr.pertemuan_id WHERE p.course_id = ?", [courseId]),
  ]);
  const totalPertemuan = Number(pertemuanTerisi[0]?.n ?? 0);
  const rata = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

  const baris = peserta.map((p) => {
    const tg = tugas.filter((t) => t.sidik_user_id === p.sidik_user_id);
    const totalBobot = tg.reduce((n, t) => n + t.bobot, 0);
    const nilaiTugas = totalBobot ? Math.round((tg.reduce((n, t) => n + Number(t.nilai ?? 0) * t.bobot, 0) / totalBobot) * 100) / 100 : null;
    const perJenis = (j: "kuis" | "uts" | "uas") => rata(kuis.filter((k) => k.sidik_user_id === p.sidik_user_id && k.jenis === j).map((k) => Number(k.nilai ?? 0)));
    const hadir = Number(presensi.find((x) => x.sidik_user_id === p.sidik_user_id)?.hadir ?? 0);
    const komponen: Record<Komponen, number | null> = {
      tugas: nilaiTugas,
      kuis: perJenis("kuis"),
      presensi: totalPertemuan ? Math.round((hadir / totalPertemuan) * 10000) / 100 : null,
      uts: perJenis("uts"),
      uas: perJenis("uas"),
    };
    const m: Partial<Record<Komponen, boolean>> = {};
    for (const x of manual.filter((x) => x.sidik_user_id === p.sidik_user_id)) {
      komponen[x.komponen] = Number(x.nilai);
      m[x.komponen] = true;
    }
    const akhir = Math.round(KOMPONEN.reduce((n, k) => n + (komponen[k] ?? 0) * bobot[k], 0)) / 100;
    return { ...p, komponen, manual: m, akhir, hadir, totalPertemuan };
  });
  return { baris, bobot };
}

import "server-only";
import { query } from "@/lib/db";
import type { ElUser } from "@/lib/session";

// Laporan aktivitas pembelajaran per kelas (FR-EL-23): materi, tugas, kuis, kehadiran, forum.

export type Aktivitas = { id: number; kode_mk: string; nama_mk: string; nama_kelas: string; prodi: string; tahun_akademik: string; dosen: string | null; peserta: number; materi: number; tugas: number; kuis: number; topik: number; hadir_persen: string | null; pertemuan_terisi: number };

export function laporanAktivitas(user: ElUser, filter: { ta?: string; prodi?: string }) {
  const s: string[] = [];
  const p: unknown[] = [];
  if (user.role === "kaprodi") {
    s.push("c.prodi = ?");
    p.push(user.prodi ?? "-");
  } else if (filter.prodi) {
    s.push("c.prodi = ?");
    p.push(filter.prodi);
  }
  if (filter.ta) {
    s.push("c.tahun_akademik = ?");
    p.push(filter.ta);
  }
  return query<Aktivitas>(
    `SELECT c.id, c.kode_mk, c.nama_mk, c.nama_kelas, c.prodi, c.tahun_akademik,
            (SELECT GROUP_CONCAT(nama SEPARATOR ', ') FROM course_teacher WHERE course_id = c.id) AS dosen,
            (SELECT COUNT(*) FROM enrollment WHERE course_id = c.id AND status = 'aktif') AS peserta,
            (SELECT COUNT(*) FROM materi m JOIN pertemuan pt ON pt.id = m.pertemuan_id WHERE pt.course_id = c.id) AS materi,
            (SELECT COUNT(*) FROM tugas WHERE course_id = c.id) AS tugas,
            (SELECT COUNT(*) FROM kuis WHERE course_id = c.id AND dipublikasi = 1) AS kuis,
            (SELECT COUNT(*) FROM forum_topik WHERE course_id = c.id) AS topik,
            (SELECT COUNT(DISTINCT pr.pertemuan_id) FROM presensi pr JOIN pertemuan pt ON pt.id = pr.pertemuan_id WHERE pt.course_id = c.id) AS pertemuan_terisi,
            (SELECT ROUND(SUM(pr.status = 'hadir') / NULLIF(COUNT(*), 0) * 100, 1) FROM presensi pr JOIN pertemuan pt ON pt.id = pr.pertemuan_id WHERE pt.course_id = c.id) AS hadir_persen
       FROM courses c ${s.length ? `WHERE ${s.join(" AND ")}` : ""} ORDER BY c.tahun_akademik DESC, c.prodi, c.nama_mk`,
    p,
  );
}

import "server-only";
import { query } from "@/lib/db";
import type { ElUser } from "@/lib/session";

export type KelasRingkas = { id: number; kode_mk: string; nama_mk: string; nama_kelas: string; sks: number; prodi: string; tahun_akademik: string; status: "aktif" | "arsip"; dosen: string | null; peserta: number };

const SELECT = `SELECT c.id, c.kode_mk, c.nama_mk, c.nama_kelas, c.sks, c.prodi, c.tahun_akademik, c.status,
       (SELECT GROUP_CONCAT(t.nama SEPARATOR ', ') FROM course_teacher t WHERE t.course_id = c.id) AS dosen,
       (SELECT COUNT(*) FROM enrollment e WHERE e.course_id = c.id AND e.status = 'aktif') AS peserta
  FROM courses c`;

/** Kelas Saya (FR-EL-02): kelas ampu (dosen) atau kelas terdaftar aktif (mahasiswa), termasuk arsip. */
export function kelasSaya(user: ElUser) {
  return query<KelasRingkas>(
    `${SELECT} WHERE c.id IN (SELECT course_id FROM course_teacher WHERE sidik_user_id = ?)
        OR c.id IN (SELECT course_id FROM enrollment WHERE sidik_user_id = ? AND status = 'aktif')
      ORDER BY c.status = 'aktif' DESC, c.tahun_akademik DESC, c.nama_mk`,
    [user.sidikUserId, user.sidikUserId],
  );
}

/** Kelas yang dapat dipantau: Kaprodi → prodinya; pimpinan/admin → semua. */
export function kelasPantauan(user: ElUser, filter: { ta?: string; prodi?: string } = {}) {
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
  return query<KelasRingkas>(`${SELECT} ${s.length ? `WHERE ${s.join(" AND ")}` : ""} ORDER BY c.tahun_akademik DESC, c.prodi, c.nama_mk`, p);
}

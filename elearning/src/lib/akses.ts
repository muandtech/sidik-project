import "server-only";
import { notFound } from "next/navigation";
import { queryOne } from "@/lib/db";
import type { ElUser } from "@/lib/session";

// Hak akses dievaluasi per kelas (PRD Bab 17).

export type Course = {
  id: number;
  sidik_kelas_id: number;
  kode_kelas: string;
  kode_mk: string;
  nama_mk: string;
  nama_kelas: string;
  sks: number;
  semester: number;
  prodi: string;
  tahun_akademik: string;
  jadwal: string | null;
  status: "aktif" | "arsip";
  nilai_terkunci: number;
};

export type PeranKelas = "dosen" | "mahasiswa" | "pemantau";

/** Peran pengguna di kelas: dosen pengampu, mahasiswa peserta aktif, atau pemantau (Kaprodi prodi / pimpinan / admin, baca saja). */
export async function aksesKelas(user: ElUser, courseId: number): Promise<{ course: Course; peran: PeranKelas }> {
  const course = Number.isInteger(courseId) ? await queryOne<Course>("SELECT * FROM courses WHERE id = ?", [courseId]) : null;
  if (!course) notFound();
  const dosen = await queryOne("SELECT 1 FROM course_teacher WHERE course_id = ? AND sidik_user_id = ?", [courseId, user.sidikUserId]);
  if (dosen) return { course, peran: "dosen" };
  // BR-EL-02: hanya peserta KRS disetujui yang aktif yang dapat mengakses kelas.
  const peserta = await queryOne("SELECT 1 FROM enrollment WHERE course_id = ? AND sidik_user_id = ? AND status = 'aktif'", [courseId, user.sidikUserId]);
  if (peserta) return { course, peran: "mahasiswa" };
  if (user.role === "admin" || user.role === "pimpinan" || (user.role === "kaprodi" && user.prodi === course.prodi)) return { course, peran: "pemantau" };
  notFound();
}

export async function wajibDosen(user: ElUser, courseId: number) {
  const a = await aksesKelas(user, courseId);
  if (a.peran !== "dosen") notFound();
  return a;
}

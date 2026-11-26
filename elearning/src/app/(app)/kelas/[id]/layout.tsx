import { TabKelas } from "@/components/tab-kelas";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/session";

const HARI = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

export default async function KelasLayout({ children, params }: LayoutProps<"/kelas/[id]">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const dosen = await query<{ nama: string }>("SELECT nama FROM course_teacher WHERE course_id = ?", [course.id]);
  const jadwal = (course.jadwal ? JSON.parse(course.jadwal) : []) as { hari: number; jam_mulai: string; jam_selesai: string; ruang: string | null }[];
  return (
    <>
      <section className="mb-4 rounded-xl border border-line bg-white px-4 py-4 sm:px-5">
        <p className="text-xs font-semibold text-campus">
          {course.kode_mk} · Kelas {course.nama_kelas} · {course.sks} SKS · {course.prodi} · {course.tahun_akademik}
          {course.status === "arsip" && " · ARSIP"}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{course.nama_mk}</h1>
        <p className="mt-1 text-sm text-muted">
          {dosen.map((d) => d.nama).join(", ") || "Dosen belum ditetapkan"}
          {jadwal.length > 0 && ` · ${jadwal.map((j) => `${HARI[j.hari]} ${j.jam_mulai}–${j.jam_selesai}${j.ruang ? ` (${j.ruang})` : ""}`).join("; ")}`}
        </p>
        {peran === "pemantau" && <p className="mt-2 text-xs font-semibold text-amber-700">Mode pantau (baca saja)</p>}
      </section>
      <TabKelas id={course.id} />
      {children}
    </>
  );
}

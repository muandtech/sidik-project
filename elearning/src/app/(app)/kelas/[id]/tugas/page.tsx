import type { Metadata } from "next";
import Link from "next/link";
import { FormTugas } from "@/components/form-tugas";
import { Card, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Tugas" };

export default async function TugasPage({ params }: PageProps<"/kelas/[id]/tugas">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const [tugas, pertemuan] = await Promise.all([
    query<{ id: number; judul: string; tenggat: string; lewat: number; terkumpul: number; dinilai: number; saya_submit: string | null; saya_nilai: string | null; saya_terlambat: number | null }>(
      `SELECT t.id, t.judul, t.tenggat, t.tenggat < NOW() AS lewat,
              (SELECT COUNT(*) FROM submission s WHERE s.tugas_id = t.id) AS terkumpul,
              (SELECT COUNT(*) FROM submission s WHERE s.tugas_id = t.id AND s.nilai IS NOT NULL) AS dinilai,
              s.submitted_at AS saya_submit, s.nilai AS saya_nilai, s.terlambat AS saya_terlambat
         FROM tugas t LEFT JOIN submission s ON s.tugas_id = t.id AND s.sidik_user_id = ?
        WHERE t.course_id = ? ORDER BY t.tenggat DESC`,
      [user.sidikUserId, course.id],
    ),
    query<{ id: number; ke: number }>("SELECT id, ke FROM pertemuan WHERE course_id = ? ORDER BY ke", [course.id]),
  ]);
  const peserta = (await query<{ n: number }>("SELECT COUNT(*) AS n FROM enrollment WHERE course_id = ? AND status = 'aktif'", [course.id]))[0].n;
  return (
    <>
      {peran === "dosen" && course.status === "aktif" && (
        <Card className="mb-5 p-4 sm:p-5">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-campus">+ Buat Tugas</summary>
            <div className="mt-3"><FormTugas courseId={course.id} pertemuan={pertemuan} /></div>
          </details>
        </Card>
      )}
      <Card>
        {tugas.length === 0 ? (
          <div className="p-5"><EmptyState>Belum ada tugas.</EmptyState></div>
        ) : (
          <ul className="divide-y divide-line">
            {tugas.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <div>
                  <Link href={`/kelas/${course.id}/tugas/${t.id}`} className="font-semibold hover:text-campus">{t.judul}</Link>
                  <p className={`text-xs ${t.lewat ? "text-muted" : "text-campus"}`}>Tenggat {formatTanggal(t.tenggat, true)}{t.lewat ? " · ditutup" : ""}</p>
                </div>
                <span className="text-xs">
                  {peran === "mahasiswa"
                    ? t.saya_nilai !== null
                      ? <span className="font-bold text-success">Nilai {Number(t.saya_nilai)}</span>
                      : t.saya_submit
                        ? <span className="text-campus">Terkumpul{t.saya_terlambat ? " (terlambat)" : ""}</span>
                        : <span className="text-danger">Belum dikumpulkan</span>
                    : `${t.terkumpul}/${peserta} terkumpul · ${t.dinilai} dinilai`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { FormKuis } from "@/components/form-kuis";
import { Card, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Kuis & Ujian" };

export default async function KuisPage({ params }: PageProps<"/kelas/[id]/kuis">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const kuis = await query<{ id: number; judul: string; jenis: string; buka_at: string; tutup_at: string; durasi_menit: number; dipublikasi: number; soal: number; nilai_saya: string | null; percobaan: number }>(
    `SELECT k.id, k.judul, k.jenis, k.buka_at, k.tutup_at, k.durasi_menit, k.dipublikasi,
            (SELECT COUNT(*) FROM kuis_soal WHERE kuis_id = k.id) AS soal,
            (SELECT MAX(a.nilai) FROM attempt a WHERE a.kuis_id = k.id AND a.sidik_user_id = ? AND a.status = 'dinilai') AS nilai_saya,
            (SELECT COUNT(*) FROM attempt a WHERE a.kuis_id = k.id ${peran === "mahasiswa" ? "AND a.sidik_user_id = ?" : ""}) AS percobaan
       FROM kuis k WHERE k.course_id = ? ${peran === "mahasiswa" ? "AND k.dipublikasi = 1" : ""} ORDER BY k.buka_at DESC`,
    peran === "mahasiswa" ? [user.sidikUserId, user.sidikUserId, course.id] : [user.sidikUserId, course.id],
  );
  return (
    <>
      {peran === "dosen" && course.status === "aktif" && (
        <Card className="mb-5 p-4 sm:p-5">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-campus">+ Buat Kuis / Ujian</summary>
            <div className="mt-3"><FormKuis courseId={course.id} /></div>
          </details>
        </Card>
      )}
      <Card>
        {kuis.length === 0 ? <div className="p-5"><EmptyState>Belum ada kuis atau ujian.</EmptyState></div> : (
          <ul className="divide-y divide-line">
            {kuis.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <div>
                  <Link href={`/kelas/${course.id}/kuis/${k.id}`} className="font-semibold hover:text-campus">{k.judul}</Link>
                  <span className="ml-2 rounded bg-green-50 px-1.5 text-[11px] font-bold text-campus uppercase">{k.jenis}</span>
                  <p className="text-xs text-muted">{formatTanggal(k.buka_at, true)} – {formatTanggal(k.tutup_at, true)} · {k.durasi_menit} menit · {k.soal} soal</p>
                </div>
                <span className="text-xs">
                  {peran === "mahasiswa"
                    ? k.nilai_saya !== null ? <span className="font-bold text-success">Nilai {Number(k.nilai_saya)}</span> : k.percobaan ? "Menunggu penilaian" : "Belum dikerjakan"
                    : `${k.dipublikasi ? "Dipublikasi" : "Draf"} · ${k.percobaan} percobaan`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Pin, Lock } from "lucide-react";
import { buatTopik } from "@/app/actions/forum";
import { AksiForm, Field, inputClass } from "@/components/form";
import { Card, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Forum" };

export default async function ForumPage({ params }: PageProps<"/kelas/[id]/forum">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const [topik, pertemuan] = await Promise.all([
    query<{ id: number; judul: string; ke: number | null; disematkan: number; ditutup: number; penulis: string; created_at: string; balasan: number; terakhir: string | null }>(
      `SELECT t.id, t.judul, p.ke, t.disematkan, t.ditutup, u.nama AS penulis, t.created_at,
              (SELECT COUNT(*) FROM forum_post fp WHERE fp.topik_id = t.id AND fp.dihapus = 0) AS balasan,
              (SELECT MAX(fp.created_at) FROM forum_post fp WHERE fp.topik_id = t.id) AS terakhir
         FROM forum_topik t JOIN users u ON u.id = t.penulis_id LEFT JOIN pertemuan p ON p.id = t.pertemuan_id
        WHERE t.course_id = ? ORDER BY t.disematkan DESC, COALESCE(terakhir, t.created_at) DESC`,
      [course.id],
    ),
    query<{ id: number; ke: number }>("SELECT id, ke FROM pertemuan WHERE course_id = ? ORDER BY ke", [course.id]),
  ]);
  return (
    <>
      {peran !== "pemantau" && (
        <Card className="mb-5 p-4 sm:p-5">
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-campus">+ Topik Diskusi Baru</summary>
            <AksiForm action={buatTopik} tombol="Buat Topik" className="mt-3" resetSukses>
              <input type="hidden" name="course_id" value={course.id} />
              <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
                <Field label="Judul" htmlFor="ft-j"><input id="ft-j" name="judul" required maxLength={160} className={inputClass} /></Field>
                <Field label="Pertemuan (opsional)" htmlFor="ft-p"><select id="ft-p" name="pertemuan_id" className={inputClass}><option value="">Umum</option>{pertemuan.map((p) => <option key={p.id} value={p.id}>Pertemuan {p.ke}</option>)}</select></Field>
              </div>
              <Field label="Isi" htmlFor="ft-i"><textarea id="ft-i" name="isi" required rows={4} className={inputClass} /></Field>
            </AksiForm>
          </details>
        </Card>
      )}
      <Card>
        {topik.length === 0 ? <div className="p-5"><EmptyState>Belum ada diskusi.</EmptyState></div> : (
          <ul className="divide-y divide-line">
            {topik.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <div>
                  <Link href={`/kelas/${course.id}/forum/${t.id}`} className="inline-flex items-center gap-1.5 font-semibold hover:text-campus">
                    {Boolean(t.disematkan) && <Pin className="size-3.5 text-campus" aria-label="Disematkan" />}
                    {Boolean(t.ditutup) && <Lock className="size-3.5 text-muted" aria-label="Ditutup" />}
                    {t.judul}
                  </Link>
                  <p className="text-xs text-muted">{t.penulis} · {t.ke ? `Pertemuan ${t.ke}` : "Umum"} · {formatTanggal(t.created_at, true)}</p>
                </div>
                <span className="text-xs text-muted">{t.balasan} balasan</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

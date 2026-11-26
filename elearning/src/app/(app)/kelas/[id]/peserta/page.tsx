import type { Metadata } from "next";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Peserta" };

// Peserta tersinkron dari KRS disetujui di SIDIK (FR-EL-01, BR-EL-02).
export default async function PesertaPage({ params }: PageProps<"/kelas/[id]/peserta">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const [dosen, peserta] = await Promise.all([
    query<{ nama: string; nidn: string | null }>("SELECT nama, nidn FROM course_teacher WHERE course_id = ?", [course.id]),
    query<{ nim: string; nama: string; email: string | null; status: string; synced_at: string }>(
      `SELECT nim, nama, email, status, synced_at FROM enrollment WHERE course_id = ? ${peran === "mahasiswa" ? "AND status = 'aktif'" : ""} ORDER BY status = 'aktif' DESC, nim`,
      [course.id],
    ),
  ]);
  return (
    <Card>
      <CardHeader title={`Dosen: ${dosen.map((d) => d.nama).join(", ") || "-"}`} action={<span className="text-xs text-muted">{peserta.filter((p) => p.status === "aktif").length} peserta aktif</span>} />
      <div className="p-4 pt-2 sm:p-5 sm:pt-2">
        {peserta.length === 0 ? <EmptyState>Belum ada peserta. Peserta muncul setelah KRS disetujui Dosen PA di SIDIK.</EmptyState> : (
          <ul className="divide-y divide-line text-sm">
            {peserta.map((p) => (
              <li key={p.nim} className={`flex flex-wrap justify-between gap-2 py-2 ${p.status === "nonaktif" ? "text-muted" : ""}`}>
                <span>{p.nama} <span className="text-xs text-muted">{p.nim}{peran !== "mahasiswa" && p.email ? ` · ${p.email}` : ""}</span></span>
                {peran !== "mahasiswa" && <span className="text-xs">{p.status === "nonaktif" ? "batal KRS (akses dicabut)" : "aktif"} · sinkron {formatTanggal(p.synced_at, true)}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

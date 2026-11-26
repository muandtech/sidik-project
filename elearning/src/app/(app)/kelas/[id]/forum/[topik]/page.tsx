import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { balasTopik, moderasiForum } from "@/app/actions/forum";
import { AksiForm, inputClass } from "@/components/form";
import { Card } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Diskusi" };

type Post = { id: number; parent_id: number | null; isi: string; dihapus: number; nama: string; role: string; created_at: string };

export default async function TopikPage({ params }: PageProps<"/kelas/[id]/forum/[topik]">) {
  const user = await requireUser();
  const p = await params;
  const { course, peran } = await aksesKelas(user, Number(p.id));
  const t = await queryOne<{ id: number; judul: string; isi: string; disematkan: number; ditutup: number; nama: string; created_at: string }>(
    "SELECT t.id, t.judul, t.isi, t.disematkan, t.ditutup, u.nama, t.created_at FROM forum_topik t JOIN users u ON u.id = t.penulis_id WHERE t.id = ? AND t.course_id = ?",
    [Number(p.topik), course.id],
  );
  if (!t) notFound();
  const posts = await query<Post>("SELECT p.id, p.parent_id, p.isi, p.dihapus, u.nama, u.role, p.created_at FROM forum_post p JOIN users u ON u.id = p.penulis_id WHERE p.topik_id = ? ORDER BY p.created_at", [t.id]);
  const bolehBalas = peran !== "pemantau" && (!t.ditutup || peran === "dosen");

  const Balasan = ({ parent, tingkat }: { parent: number | null; tingkat: number }) => (
    <ul className={tingkat ? "mt-2 space-y-2 border-l-2 border-line pl-3 sm:pl-5" : "space-y-3"}>
      {posts.filter((x) => x.parent_id === parent).map((x) => (
        <li key={x.id}>
          <div className="rounded-lg border border-line bg-white p-3 text-sm">
            <p className="text-xs text-muted"><span className={`font-semibold ${x.role === "dosen" || x.role === "kaprodi" ? "text-campus" : "text-ink"}`}>{x.nama}</span> · {formatTanggal(x.created_at, true)}</p>
            <p className="mt-1 whitespace-pre-line">{x.dihapus ? <em className="text-muted">Balasan dihapus moderator.</em> : x.isi}</p>
            <div className="mt-1 flex flex-wrap gap-3">
              {bolehBalas && tingkat < 3 && !x.dihapus && (
                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-campus">Balas</summary>
                  <AksiForm action={balasTopik} tombol="Kirim" className="mt-2" resetSukses>
                    <input type="hidden" name="topik_id" value={t.id} />
                    <input type="hidden" name="parent_id" value={x.id} />
                    <textarea aria-label="Balasan" name="isi" required rows={2} className={inputClass} />
                  </AksiForm>
                </details>
              )}
              {peran === "dosen" && !x.dihapus && (
                <AksiForm action={moderasiForum} tombol="Hapus" varian="bahaya" konfirmasi="Hapus balasan ini?" className="[&_button]:px-2 [&_button]:py-0 [&_button]:text-xs">
                  <input type="hidden" name="id" value={x.id} /><input type="hidden" name="aksi" value="hapus" />
                </AksiForm>
              )}
            </div>
          </div>
          <Balasan parent={x.id} tingkat={tingkat + 1} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <Card className="mb-4 p-4 sm:p-5">
        <h2 className="text-lg font-bold">{t.judul}</h2>
        <p className="text-xs text-muted">{t.nama} · {formatTanggal(t.created_at, true)}{t.ditutup ? " · ditutup" : ""}</p>
        <p className="mt-3 text-sm whitespace-pre-line">{t.isi}</p>
        {peran === "dosen" && (
          <div className="mt-3 flex gap-2">
            <AksiForm action={moderasiForum} tombol={t.disematkan ? "Lepas Sematan" : "Sematkan"} varian="biasa"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="aksi" value="sematkan" /></AksiForm>
            <AksiForm action={moderasiForum} tombol={t.ditutup ? "Buka Topik" : "Tutup Topik"} varian="biasa"><input type="hidden" name="id" value={t.id} /><input type="hidden" name="aksi" value="tutup" /></AksiForm>
          </div>
        )}
      </Card>
      <Balasan parent={null} tingkat={0} />
      {bolehBalas && (
        <Card className="mt-4 p-4 sm:p-5">
          <AksiForm action={balasTopik} tombol="Kirim Balasan" resetSukses>
            <input type="hidden" name="topik_id" value={t.id} />
            <textarea aria-label="Balasan" name="isi" required rows={3} placeholder="Tulis balasan…" className={inputClass} />
          </AksiForm>
        </Card>
      )}
    </>
  );
}

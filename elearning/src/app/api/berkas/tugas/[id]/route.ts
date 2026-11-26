import { aksesKelas } from "@/lib/akses";
import { bacaBerkas, responsBerkas } from "@/lib/berkas";
import { queryOne } from "@/lib/db";
import { getUser } from "@/lib/session";

// Lampiran soal tugas untuk anggota kelas.
export async function GET(_req: Request, ctx: RouteContext<"/api/berkas/tugas/[id]">) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const t = await queryOne<{ course_id: number; lampiran: string | null; lampiran_nama: string }>("SELECT course_id, lampiran, lampiran_nama FROM tugas WHERE id = ?", [Number((await ctx.params).id) || 0]);
  if (!t?.lampiran) return new Response(null, { status: 404 });
  await aksesKelas(user, t.course_id);
  return responsBerkas(await bacaBerkas(t.lampiran), t.lampiran_nama, "application/octet-stream");
}

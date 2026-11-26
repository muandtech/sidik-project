import { aksesKelas } from "@/lib/akses";
import { bacaBerkas, responsBerkas } from "@/lib/berkas";
import { queryOne } from "@/lib/db";
import { getUser } from "@/lib/session";

export async function GET(_req: Request, ctx: RouteContext<"/api/berkas/materi/[id]">) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const m = await queryOne<{ course_id: number; berkas: string | null; berkas_nama: string; berkas_tipe: string; terbit: number }>(
    "SELECT p.course_id, m.berkas, m.berkas_nama, m.berkas_tipe, m.publish_at <= NOW() AS terbit FROM materi m JOIN pertemuan p ON p.id = m.pertemuan_id WHERE m.id = ?",
    [Number((await ctx.params).id) || 0],
  );
  if (!m?.berkas) return new Response(null, { status: 404 });
  const { peran } = await aksesKelas(user, m.course_id);
  if (!m.terbit && peran === "mahasiswa") return new Response(null, { status: 404 });
  return responsBerkas(await bacaBerkas(m.berkas), m.berkas_nama, m.berkas_tipe);
}

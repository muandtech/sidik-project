import { aksesKelas } from "@/lib/akses";
import { bacaBerkas, responsBerkas } from "@/lib/berkas";
import { queryOne } from "@/lib/db";
import { getUser } from "@/lib/session";

// Berkas jawaban: pemiliknya dan dosen pengampu/pemantau kelas.
export async function GET(_req: Request, ctx: RouteContext<"/api/berkas/submission/[id]">) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const s = await queryOne<{ course_id: number; sidik_user_id: number; berkas: string | null; berkas_nama: string; berkas_tipe: string }>(
    "SELECT t.course_id, s.sidik_user_id, s.berkas, s.berkas_nama, s.berkas_tipe FROM submission s JOIN tugas t ON t.id = s.tugas_id WHERE s.id = ?",
    [Number((await ctx.params).id) || 0],
  );
  if (!s?.berkas) return new Response(null, { status: 404 });
  const { peran } = await aksesKelas(user, s.course_id);
  if (peran === "mahasiswa" && s.sidik_user_id !== user.sidikUserId) return new Response(null, { status: 404 });
  return responsBerkas(await bacaBerkas(s.berkas), s.berkas_nama, s.berkas_tipe);
}

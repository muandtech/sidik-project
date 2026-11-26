import { bacaBukti } from "@/lib/bukti-bayar";
import { queryOne } from "@/lib/db";
import { getSessionUser } from "@/lib/session";

// Foto profil unggahan: dapat dilihat pemiliknya dan staf (bukan mahasiswa lain).
export async function GET(_req: Request, ctx: RouteContext<"/api/foto/[id]">) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const id = Number((await ctx.params).id);
  if (user.role === "mahasiswa" && user.mahasiswaId !== id) return new Response(null, { status: 404 });
  const m = await queryOne<{ foto_berkas: string | null }>("SELECT foto_berkas FROM mahasiswa WHERE id = ?", [Number.isInteger(id) ? id : 0]);
  const isi = m?.foto_berkas ? await bacaBukti(m.foto_berkas).catch(() => null) : null;
  if (!isi) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(isi), {
    headers: { "Content-Type": m!.foto_berkas!.endsWith(".png") ? "image/png" : "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}

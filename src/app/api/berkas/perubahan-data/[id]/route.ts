import { bacaBukti } from "@/lib/bukti-bayar";
import { queryOne } from "@/lib/db";
import { punyaIzin } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

// Dokumen pendukung perubahan data: pemohon & BAAK.
export async function GET(_req: Request, ctx: RouteContext<"/api/berkas/perubahan-data/[id]">) {
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 401 });
  const d = await queryOne<{ berkas: string | null; berkas_tipe: string; mahasiswa_id: number }>(
    "SELECT berkas, berkas_tipe, mahasiswa_id FROM pengajuan_perubahan_data WHERE id = ?",
    [Number((await ctx.params).id) || 0],
  );
  if (!d?.berkas || (d.mahasiswa_id !== user.mahasiswaId && !(await punyaIzin(user, "master", "U")))) return new Response(null, { status: 404 });
  const isi = await bacaBukti(d.berkas).catch(() => null);
  if (!isi) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(isi), { headers: { "Content-Type": d.berkas_tipe, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

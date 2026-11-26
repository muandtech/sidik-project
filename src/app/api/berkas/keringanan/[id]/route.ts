import { bacaBukti } from "@/lib/bukti-bayar";
import { queryOne } from "@/lib/db";
import { punyaIzin } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

// Dokumen pendukung keringanan: hanya pemohon dan pemroses (izin keringanan:A).
export async function GET(_req: Request, ctx: RouteContext<"/api/berkas/keringanan/[id]">) {
  const user = await getSessionUser();
  if (!user) return new Response("Silakan login.", { status: 401 });
  const id = Number((await ctx.params).id);
  const d = await queryOne<{ berkas: string | null; berkas_tipe: string; berkas_nama_asli: string; user_id: number }>(
    `SELECT p.berkas, p.berkas_tipe, p.berkas_nama_asli, m.user_id FROM pengajuan_keringanan p
       JOIN tagihan t ON t.id = p.tagihan_id JOIN mahasiswa m ON m.id = t.mahasiswa_id WHERE p.id = ?`,
    [Number.isInteger(id) ? id : 0],
  );
  if (!d?.berkas || (d.user_id !== user.userId && !(await punyaIzin(user, "keringanan", "A")))) {
    return new Response("Dokumen tidak ditemukan.", { status: 404 });
  }
  const isi = await bacaBukti(d.berkas).catch(() => null);
  if (!isi) return new Response("Berkas tidak ditemukan di server.", { status: 404 });
  return new Response(new Uint8Array(isi), {
    headers: {
      "Content-Type": d.berkas_tipe,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(d.berkas_nama_asli)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

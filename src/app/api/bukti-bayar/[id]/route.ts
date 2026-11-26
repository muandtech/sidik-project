import type { NextRequest } from "next/server";
import { bacaBukti } from "@/lib/bukti-bayar";
import { getBerkasKonfirmasi } from "@/lib/konfirmasi";
import { getSessionUser } from "@/lib/session";

// Bukti transfer hanya dapat dibuka oleh mahasiswa pemilik tagihan dan Admin Keuangan.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/bukti-bayar/[id]">) {
  const user = await getSessionUser();
  if (!user) return new Response("Silakan login terlebih dahulu.", { status: 401 });

  const id = Number((await ctx.params).id);
  const data = Number.isInteger(id) && id > 0 ? await getBerkasKonfirmasi(id) : null;
  // 404 juga untuk berkas milik orang lain, supaya keberadaannya tidak terungkap.
  if (!data || (user.role !== "keuangan" && data.mahasiswa_user_id !== user.userId)) {
    return new Response("Bukti tidak ditemukan.", { status: 404 });
  }

  const isi = await bacaBukti(data.berkas).catch(() => null);
  if (!isi) return new Response("Berkas bukti tidak ditemukan di server.", { status: 404 });

  const namaAscii = data.berkas_nama_asli.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(new Uint8Array(isi), {
    headers: {
      "Content-Type": data.berkas_tipe,
      "Content-Disposition": `inline; filename="${namaAscii}"; filename*=UTF-8''${encodeURIComponent(data.berkas_nama_asli)}`,
      "Cache-Control": "private, no-store",
      // Tipe sudah divalidasi dari isi berkas saat unggah; nosniff mencegah browser menebak tipe lain.
      "X-Content-Type-Options": "nosniff",
    },
  });
}

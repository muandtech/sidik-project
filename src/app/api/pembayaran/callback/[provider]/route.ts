import { prosesCallback } from "@/lib/pembayaran/callback";

// Endpoint callback/webhook payment gateway (FR-KEU-06). Daftarkan URL ini di dashboard penyedia:
//   https://<domain>/api/pembayaran/callback/midtrans
export async function POST(req: Request, ctx: RouteContext<"/api/pembayaran/callback/[provider]">) {
  const { provider } = await ctx.params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip");
  try {
    const hasil = await prosesCallback(provider, await req.text(), req.headers, ip);
    return Response.json({ message: hasil.pesan }, { status: hasil.status });
  } catch {
    return Response.json({ message: "provider tidak dikenal" }, { status: 404 });
  }
}

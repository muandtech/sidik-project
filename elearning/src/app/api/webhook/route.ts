import { catatSync, prosesEvent } from "@/lib/sync";
import { cekTandaTanganWebhook } from "@/lib/sidik";

/** Penerima webhook SIDIK (X-SIDIK-Signature). Daftarkan URL ini sebagai Webhook URL client di SIDIK. */
export async function POST(req: Request) {
  const body = await req.text();
  if (!cekTandaTanganWebhook(body, req.headers.get("x-sidik-signature"))) {
    await catatSync("webhook", null, "gagal", "tanda tangan tidak valid");
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }
  const { id, event, data } = JSON.parse(body) as { id: number; event: string; data: Record<string, unknown> };
  try {
    await prosesEvent(event, data);
    await catatSync("webhook", `${event}#${id}`, "sukses", "diproses");
    return Response.json({ ok: true });
  } catch (e) {
    await catatSync("webhook", `${event}#${id}`, "gagal", e instanceof Error ? e.message : "gagal");
    // Non-2xx agar SIDIK mengirim ulang (retry).
    return Response.json({ error: "gagal diproses" }, { status: 500 });
  }
}

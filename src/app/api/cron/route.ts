import { catatAudit } from "@/lib/audit";
import { kirimNotifikasiTertunda } from "@/lib/notifikasi";
import { rekonsiliasiOtomatis } from "@/lib/pembayaran/rekonsiliasi";
import { kirimPengingatTagihan } from "@/lib/pengingat";
import { kirimEventTertunda } from "@/lib/webhook";

/**
 * Job terjadwal SIDIK (SD-S4-09, FR-API-06). Panggil tiap 5–15 menit dari cron server:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://sidik.../api/cron
 * Pengingat tagihan hanya terkirim sekali per termin per H-7/H-3/H-1.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const rekonsiliasi = await rekonsiliasiOtomatis();
  const pengingat = await kirimPengingatTagihan();
  const [notifikasi, webhook] = await Promise.all([kirimNotifikasiTertunda(500), kirimEventTertunda(200)]);
  const hasil = { rekonsiliasi, pengingat, notifikasi, webhook };
  await catatAudit(null, "cron", JSON.stringify(hasil).slice(0, 255));
  return Response.json(hasil);
}

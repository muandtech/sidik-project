import { kirimEventTertunda } from "@/lib/webhook";

/**
 * Worker antrean webhook (FR-API-06). Panggil berkala (mis. cron tiap 1–5 menit):
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://sidik.../api/integrasi/worker
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await kirimEventTertunda(200));
}

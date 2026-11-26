import "server-only";
import { createHmac } from "node:crypto";
import { db, query } from "@/lib/db";

// Pengiriman webhook event integrasi (FR-API-04) dengan retry & backoff eksponensial (FR-API-06).

const MAKS_PERCOBAAN = 8;

type Event = { id: number; tipe: string; payload: string; percobaan: number };

/**
 * Mengirim event yang jatuh tempo ke semua client aktif yang punya webhook_url.
 * Header X-SIDIK-Signature = HMAC-SHA256(body) dengan kunci = SHA-256 hex dari client secret.
 */
export async function kirimEventTertunda(batas = 50) {
  const [events, clients] = await Promise.all([
    query<Event>(
      `SELECT id, tipe, payload, percobaan FROM integration_event
        WHERE status = 'menunggu' AND kirim_berikutnya <= NOW() ORDER BY id LIMIT ?`,
      [batas],
    ),
    query<{ client_id: string; webhook_url: string; secret_hash: string | null }>(
      "SELECT client_id, webhook_url, secret_hash FROM oauth_client WHERE aktif = 1 AND webhook_url IS NOT NULL AND webhook_url <> ''",
    ),
  ]);
  let terkirim = 0;
  for (const e of events) {
    // Klaim event agar dua worker tidak mengirim event yang sama.
    const [klaim] = await db.execute(
      "UPDATE integration_event SET kirim_berikutnya = NOW() + INTERVAL 2 MINUTE WHERE id = ? AND status = 'menunggu' AND percobaan = ?",
      [e.id, e.percobaan],
    );
    if ((klaim as { affectedRows: number }).affectedRows === 0) continue;

    if (clients.length === 0) {
      await db.execute("UPDATE integration_event SET status = 'terkirim', terkirim_at = NOW(), pesan_error = 'tanpa penerima' WHERE id = ?", [e.id]);
      continue;
    }
    const body = JSON.stringify({ id: e.id, event: e.tipe, data: JSON.parse(e.payload) });
    const hasil = await Promise.all(
      clients.map(async (c) => {
        try {
          const res = await fetch(c.webhook_url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-SIDIK-Event": e.tipe,
              "X-SIDIK-Event-Id": String(e.id),
              ...(c.secret_hash ? { "X-SIDIK-Signature": `sha256=${createHmac("sha256", c.secret_hash).update(body).digest("hex")}` } : {}),
            },
            body,
            signal: AbortSignal.timeout(8000),
          });
          return res.ok ? null : `${c.client_id}: HTTP ${res.status}`;
        } catch (err) {
          return `${c.client_id}: ${err instanceof Error ? err.message : "gagal"}`;
        }
      }),
    );
    const gagal = hasil.filter(Boolean).join("; ").slice(0, 255);
    if (!gagal) {
      await db.execute("UPDATE integration_event SET status = 'terkirim', terkirim_at = NOW(), pesan_error = NULL, percobaan = percobaan + 1 WHERE id = ?", [e.id]);
      terkirim++;
    } else {
      const ke = e.percobaan + 1;
      await db.execute(
        `UPDATE integration_event SET percobaan = ?, pesan_error = ?, status = ?, kirim_berikutnya = NOW() + INTERVAL ? MINUTE WHERE id = ?`,
        [ke, gagal, ke >= MAKS_PERCOBAAN ? "gagal" : "menunggu", 2 ** Math.min(ke, 10), e.id],
      );
    }
  }
  return { diproses: events.length, terkirim };
}

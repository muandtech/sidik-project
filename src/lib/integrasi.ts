import "server-only";
import { after } from "next/server";
import type { PoolConnection } from "mysql2/promise";

export type TipeEvent = "kelas.dipublikasi" | "krs.disetujui" | "krs.diubah" | "nilai.dipublikasi" | "user.dinonaktifkan";

/**
 * Mencatat event integrasi di dalam transaksi yang sama dengan perubahan datanya (outbox),
 * sehingga event tidak hilang bila pengiriman webhook gagal. Pengiriman dilakukan worker (lib/webhook).
 */
export async function catatEvent(conn: PoolConnection, tipe: TipeEvent, payload: Record<string, unknown>) {
  await conn.execute("INSERT INTO integration_event (tipe, payload) VALUES (?, ?)", [
    tipe,
    JSON.stringify({ ...payload, terjadi_at: new Date().toISOString() }),
  ]);
  // Dikirim setelah respons selesai (transaksi sudah commit); yang gagal diulang worker /api/integrasi/worker.
  after(async () => {
    const { kirimEventTertunda } = await import("@/lib/webhook");
    await kirimEventTertunda().catch((e) => console.error("[webhook]", e));
  });
}

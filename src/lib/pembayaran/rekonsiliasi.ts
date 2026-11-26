import "server-only";
import { db, query } from "@/lib/db";
import { alertKeuangan, terapkanStatusPembayaran } from "@/lib/pembayaran/callback";
import { getGateway } from "@/lib/pembayaran/gateway";

/**
 * Job terjadwal (UC-SD-21 alur alternatif): pembayaran yang callback-nya tidak diterima dicek langsung ke gateway;
 * kode yang lewat masa berlaku ditandai kedaluwarsa.
 */
export async function rekonsiliasiOtomatis() {
  await db.execute("UPDATE pembayaran_online SET status = 'kedaluwarsa' WHERE status = 'menunggu' AND expires_at <= NOW() - INTERVAL 1 HOUR");
  const gateway = getGateway();
  if (!gateway.cekStatus) return { dicek: 0, lunas: 0 };
  const menunggu = await query<{ order_id: string }>(
    `SELECT order_id FROM pembayaran_online WHERE status = 'menunggu' AND provider = ?
        AND created_at < NOW() - INTERVAL 10 MINUTE AND expires_at > NOW() - INTERVAL 1 HOUR ORDER BY id LIMIT 100`,
    [gateway.nama],
  );
  let lunas = 0;
  for (const m of menunggu) {
    try {
      const cb = await gateway.cekStatus(m.order_id);
      if (!cb.valid || !cb.orderId) continue;
      const hasil = await terapkanStatusPembayaran({ orderId: cb.orderId, ref: cb.ref, status: cb.status, jumlah: cb.jumlah }, `${gateway.nama}-cek-status`);
      if (hasil === "lunas diproses") lunas++;
    } catch (e) {
      await alertKeuangan(`Cek status ${m.order_id}: ${e instanceof Error ? e.message : "gagal"}`);
    }
  }
  return { dicek: menunggu.length, lunas };
}

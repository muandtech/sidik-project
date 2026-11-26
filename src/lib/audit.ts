import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { db } from "@/lib/db";
import { getClientInfo } from "@/lib/session";

/** Data sebelum/sesudah perubahan (FR-ADM-03), disimpan sebagai JSON. */
export type DataAudit = { lama?: unknown; baru?: unknown };

/** Mencatat aksi ke audit_log; kirim `conn` agar ikut dalam transaksi yang sedang berjalan. */
export async function catatAudit(
  userId: number | null,
  aksi: string,
  keterangan: string | null = null,
  conn?: PoolConnection,
  data?: DataAudit,
) {
  const { ip, userAgent } = await getClientInfo();
  await (conn ?? db).execute(
    `INSERT INTO audit_log (user_id, aksi, keterangan, data_lama, data_baru, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      aksi,
      keterangan?.slice(0, 255) ?? null,
      data?.lama === undefined ? null : JSON.stringify(data.lama),
      data?.baru === undefined ? null : JSON.stringify(data.baru),
      ip,
      userAgent,
    ],
  );
}

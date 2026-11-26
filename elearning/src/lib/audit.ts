import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { db } from "@/lib/db";

/** Audit perubahan nilai & pengaturan kuis (FR-EL-24). */
export async function catatAudit(userId: number | null, aksi: string, keterangan: string, conn?: PoolConnection, data?: unknown) {
  await (conn ?? db).execute("INSERT INTO audit_log (user_id, aksi, keterangan, data) VALUES (?, ?, ?, ?)", [
    userId,
    aksi,
    keterangan.slice(0, 255),
    data === undefined ? null : JSON.stringify(data),
  ]);
}

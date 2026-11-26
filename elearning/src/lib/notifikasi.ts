import "server-only";
import type { PoolConnection } from "mysql2/promise";
import { db } from "@/lib/db";

/** Notifikasi ke seluruh peserta aktif kelas (FR-EL-13: materi baru, tugas baru, nilai terbit). */
export async function kabariPeserta(conn: PoolConnection | null, courseId: number, judul: string, pesan: string, tautan: string) {
  await (conn ?? db).execute(
    `INSERT INTO notifikasi (sidik_user_id, judul, pesan, tautan)
     SELECT sidik_user_id, ?, ?, ? FROM enrollment WHERE course_id = ? AND status = 'aktif'`,
    [judul.slice(0, 160), pesan.slice(0, 255), tautan, courseId],
  );
}

export async function kabari(conn: PoolConnection | null, sidikUserId: number, judul: string, pesan: string, tautan: string) {
  await (conn ?? db).execute("INSERT INTO notifikasi (sidik_user_id, judul, pesan, tautan) VALUES (?, ?, ?, ?)", [sidikUserId, judul.slice(0, 160), pesan.slice(0, 255), tautan]);
}

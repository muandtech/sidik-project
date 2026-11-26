import { db, query } from "@/lib/db";
import { selesaikanAttemptKedaluwarsa } from "@/lib/kuis";
import { syncKelas } from "@/lib/sync";

/**
 * Job terjadwal E-Learning (tiap 5–15 menit): sinkron kelas & peserta sebagai cadangan webhook (UC-EL-03),
 * menutup attempt kuis yang waktunya habis (BR-EL-06), dan notifikasi tenggat tugas H-1 (FR-EL-13).
 *   curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3001/api/cron
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const hasil: Record<string, unknown> = {};
  hasil.sync = await syncKelas().catch((e) => ({ error: e instanceof Error ? e.message : "gagal" }));
  hasil.attempt = await selesaikanAttemptKedaluwarsa();
  const tugas = await query<{ id: number; course_id: number; judul: string }>(
    `SELECT t.id, t.course_id, t.judul FROM tugas t WHERE t.tenggat BETWEEN NOW() + INTERVAL 23 HOUR AND NOW() + INTERVAL 24 HOUR
       AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.aksi = 'pengingat_tugas' AND a.keterangan = CONCAT('tugas #', t.id))`,
  );
  for (const t of tugas) {
    await db.execute(
      `INSERT INTO notifikasi (sidik_user_id, judul, pesan, tautan)
       SELECT e.sidik_user_id, 'Tenggat tugas besok', ?, ? FROM enrollment e
        WHERE e.course_id = ? AND e.status = 'aktif'
          AND NOT EXISTS (SELECT 1 FROM submission s WHERE s.tugas_id = ? AND s.sidik_user_id = e.sidik_user_id)`,
      [`${t.judul} berakhir dalam 24 jam.`, `/kelas/${t.course_id}/tugas/${t.id}`, t.course_id, t.id],
    );
    await db.execute("INSERT INTO audit_log (aksi, keterangan) VALUES ('pengingat_tugas', ?)", [`tugas #${t.id}`]);
  }
  hasil.pengingat = tugas.length;
  return Response.json(hasil);
}

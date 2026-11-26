import { jsonGalat, requireService } from "@/lib/api-integrasi";
import { withTransaction } from "@/lib/db";

/** Rekap presensi per mahasiswa dari E-Learning (opsional, PRD 3.2) untuk syarat ujian dan laporan. */
export async function POST(req: Request) {
  const auth = await requireService(req, "presensi:write");
  if ("galat" in auth) return auth.galat;
  let body: { kelas_id?: unknown; rekap?: { nim?: unknown; hadir?: unknown; total?: unknown }[] };
  try {
    body = await req.json();
  } catch {
    return jsonGalat(400, "invalid_request", "Body harus JSON.");
  }
  const kelasId = Number(body.kelas_id);
  if (!Number.isInteger(kelasId) || !Array.isArray(body.rekap)) {
    return jsonGalat(400, "invalid_request", "Format: { kelas_id, rekap: [{ nim, hadir, total }] }.");
  }
  const diperbarui = await withTransaction(async (conn) => {
    let n = 0;
    for (const r of body.rekap!) {
      const hadir = Number(r.hadir);
      const total = Number(r.total);
      if (!Number.isInteger(hadir) || !Number.isInteger(total) || hadir < 0 || total < hadir || total > 100) continue;
      const [hasil] = await conn.execute(
        `INSERT INTO rekap_presensi (krs_detail_id, hadir, total)
         SELECT kd.id, ?, ? FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
          WHERE kd.kelas_id = ? AND m.nim = ? AND k.status = 'disetujui'
         ON DUPLICATE KEY UPDATE hadir = VALUES(hadir), total = VALUES(total)`,
        [hadir, total, kelasId, String(r.nim ?? "")],
      );
      n += (hasil as { affectedRows: number }).affectedRows > 0 ? 1 : 0;
    }
    return n;
  });
  return Response.json({ kelas_id: kelasId, diperbarui });
}

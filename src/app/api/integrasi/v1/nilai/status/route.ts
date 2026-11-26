import type { NextRequest } from "next/server";
import { jsonGalat, requireService } from "@/lib/api-integrasi";
import { query } from "@/lib/db";

/** Status validasi & publikasi nilai per mahasiswa untuk ditampilkan di E-Learning (UC-EL-09 langkah 5). */
export async function GET(req: NextRequest) {
  const auth = await requireService(req, "nilai:write");
  if ("galat" in auth) return auth.galat;
  const kelasId = Number(req.nextUrl.searchParams.get("kelas_id"));
  if (!Number.isInteger(kelasId)) return jsonGalat(400, "invalid_request", "kelas_id wajib.");
  const data = await query(
    `SELECT m.nim, n.nilai_angka, n.nilai_huruf, COALESCE(n.status, 'belum_ada') AS status, n.sumber, n.dipublikasi_at
       FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
       LEFT JOIN nilai n ON n.krs_detail_id = kd.id WHERE kd.kelas_id = ? AND k.status = 'disetujui' ORDER BY m.nim`,
    [kelasId],
  );
  return Response.json({ kelas_id: kelasId, data });
}

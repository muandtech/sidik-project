import { jsonGalat, requireService } from "@/lib/api-integrasi";
import { query, queryOne } from "@/lib/db";

/** FR-API-02: peserta kelas berdasarkan KRS disetujui (data minimum, tanpa data keuangan — BR-SD-12). */
export async function GET(req: Request, ctx: RouteContext<"/api/integrasi/v1/kelas/[id]/peserta">) {
  const auth = await requireService(req, "peserta:read");
  if ("galat" in auth) return auth.galat;
  const id = Number((await ctx.params).id);
  const kelas = Number.isInteger(id) ? await queryOne<{ id: number }>("SELECT id FROM kelas WHERE id = ? AND dipublikasi = 1", [id]) : null;
  if (!kelas) return jsonGalat(404, "not_found", "Kelas tidak ditemukan atau belum dipublikasi.");
  const peserta = await query(
    `SELECT u.id AS user_id, m.nim, m.nama, u.email, p.kode AS prodi, m.angkatan, k.diproses_at AS disetujui_at
       FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
       JOIN users u ON u.id = m.user_id JOIN prodi p ON p.id = m.prodi_id
      WHERE kd.kelas_id = ? AND k.status = 'disetujui' AND u.status = 'aktif'
      ORDER BY m.nim`,
    [id],
  );
  return Response.json({ kelas_id: id, data: peserta });
}

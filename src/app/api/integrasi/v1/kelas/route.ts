import type { NextRequest } from "next/server";
import { jsonGalat, requireService } from "@/lib/api-integrasi";
import { query, queryOne } from "@/lib/db";

/**
 * FR-API-01: daftar kelas terpublikasi, dosen pengampu, dan jadwal per tahun akademik.
 * ?tahun_akademik=20261 (default semester aktif) & ?updated_since=ISO-8601 untuk sinkron inkremental.
 */
export async function GET(req: NextRequest) {
  const auth = await requireService(req, "kelas:read");
  if ("galat" in auth) return auth.galat;
  const p = req.nextUrl.searchParams;
  const ta = p.get("tahun_akademik")
    ? await queryOne<{ id: number; kode: string }>("SELECT id, kode FROM tahun_akademik WHERE kode = ?", [p.get("tahun_akademik")])
    : await queryOne<{ id: number; kode: string }>("SELECT id, kode FROM tahun_akademik WHERE aktif = 1");
  if (!ta) return jsonGalat(404, "not_found", "Tahun akademik tidak ditemukan.");
  const sejak = p.get("updated_since");
  if (sejak && Number.isNaN(Date.parse(sejak))) return jsonGalat(400, "invalid_request", "updated_since harus ISO-8601.");

  const kelas = await query<Record<string, unknown> & { id: number }>(
    `SELECT kl.id, CONCAT(mk.kode, '-', kl.nama) AS kode_kelas, kl.nama AS nama_kelas, mk.kode AS kode_mk, mk.nama AS nama_mk,
            mk.sks, mk.semester, p.kode AS prodi, d.id AS dosen_id, d.nidn AS dosen_nidn, d.nama AS dosen_nama,
            d.user_id AS dosen_user_id, kl.kuota, kl.terisi AS jumlah_peserta, DATE_FORMAT(kl.updated_at, '%Y-%m-%dT%H:%i:%s+07:00') AS updated_at
       FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
       JOIN prodi p ON p.id = ku.prodi_id LEFT JOIN dosen d ON d.id = kl.dosen_id
      WHERE kl.tahun_akademik_id = ? AND kl.dipublikasi = 1 ${sejak ? "AND kl.updated_at >= ?" : ""}
      ORDER BY kl.id`,
    sejak ? [ta.id, new Date(sejak)] : [ta.id],
  );
  const jadwal = kelas.length
    ? await query<{ kelas_id: number; hari: number; jam_mulai: string; jam_selesai: string; ruang: string | null }>(
        `SELECT j.kelas_id, j.hari, TIME_FORMAT(j.jam_mulai, '%H:%i') AS jam_mulai, TIME_FORMAT(j.jam_selesai, '%H:%i') AS jam_selesai, r.nama AS ruang
           FROM jadwal_kelas j LEFT JOIN ruang r ON r.id = j.ruang_id WHERE j.kelas_id IN (?)`,
        [kelas.map((k) => k.id)],
      )
    : [];
  return Response.json({
    tahun_akademik: ta.kode,
    data: kelas.map((k) => ({ ...k, jadwal: jadwal.filter((j) => j.kelas_id === k.id).map((j) => ({ hari: j.hari, jam_mulai: j.jam_mulai, jam_selesai: j.jam_selesai, ruang: j.ruang })) })),
  });
}

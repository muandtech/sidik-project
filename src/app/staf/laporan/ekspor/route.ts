import type { NextRequest } from "next/server";
import { keCsv, responsCsv } from "@/lib/csv";
import { queryOne } from "@/lib/db";
import { laporanPerProdi } from "@/lib/laporan-akademik";
import { punyaIzin } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

// FR-ADM-06: ekspor laporan akademik & keuangan per prodi ke Excel (CSV).
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !(await punyaIzin(user, "laporan", "R"))) return new Response("Tidak diizinkan.", { status: 403 });
  const taId = Number(req.nextUrl.searchParams.get("ta")) || 0;
  let prodiId = Number(req.nextUrl.searchParams.get("prodi")) || null;
  if (user.role === "kaprodi") prodiId = (await queryOne<{ id: number }>("SELECT id FROM prodi WHERE kaprodi_id = ?", [user.dosenId ?? 0]))?.id ?? -1;
  const rows = await laporanPerProdi(taId, prodiId);
  return responsCsv(
    `laporan-akademik-${taId}.csv`,
    keCsv(
      ["Prodi", "Mhs Aktif", "Cuti", "KRS Disetujui", "KRS Menunggu PA", "KRS Draf/Ditolak", "IPK Rata-rata", "IPK < 2,5", "Kelas", "Kelas Nilai Terbit", "Kehadiran %", "Tagihan", "Diterima", "Menunggak"],
      rows.map((r) => [r.prodi, r.aktif, r.cuti, r.krs_disetujui, r.krs_menunggu, r.krs_draf, r.ipk_rata, r.ipk_bawah, r.kelas, r.kelas_terpublikasi, r.hadir_persen, Number(r.tagihan), Number(r.diterima), r.menunggak]),
    ),
  );
}

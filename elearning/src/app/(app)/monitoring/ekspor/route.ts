import type { NextRequest } from "next/server";
import { keCsv, responsCsv } from "@/lib/csv";
import { laporanAktivitas } from "@/lib/laporan";
import { getUser } from "@/lib/session";

export async function GET(req: NextRequest) {
  const user = await getUser();
  if (!user || !["kaprodi", "pimpinan", "admin"].includes(user.role)) return new Response("Tidak diizinkan.", { status: 403 });
  const p = req.nextUrl.searchParams;
  const rows = await laporanAktivitas(user, { ta: p.get("ta") ?? undefined, prodi: p.get("prodi") ?? undefined });
  return responsCsv("aktivitas-pembelajaran.csv", keCsv(
    ["Tahun", "Prodi", "Kode MK", "Mata Kuliah", "Kelas", "Dosen", "Peserta", "Materi", "Tugas", "Kuis/Ujian", "Topik Forum", "Pertemuan Dipresensi", "Kehadiran %"],
    rows.map((r) => [r.tahun_akademik, r.prodi, r.kode_mk, r.nama_mk, r.nama_kelas, r.dosen, r.peserta, r.materi, r.tugas, r.kuis, r.topik, r.pertemuan_terisi, r.hadir_persen]),
  ));
}

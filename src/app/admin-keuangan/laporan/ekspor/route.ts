import type { NextRequest } from "next/server";
import { keCsv, responsCsv } from "@/lib/csv";
import { bacaFilter, daftarTunggakan, rekapMetode, rekapPer } from "@/lib/laporan-keuangan";
import { punyaIzin } from "@/lib/rbac";
import { getSessionUser } from "@/lib/session";

// Ekspor laporan keuangan ke Excel (CSV) — FR-KEU-14.
export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !(await punyaIzin(user, "laporan", "R")) || !(await punyaIzin(user, "tagihan", "R"))) {
    return new Response("Tidak diizinkan.", { status: 403 });
  }
  const p = Object.fromEntries(req.nextUrl.searchParams);
  const f = bacaFilter(p);
  const jenis = p.jenis;
  if (jenis === "tunggakan") {
    const rows = await daftarTunggakan(f);
    return responsCsv("tunggakan.csv", keCsv(["NIM", "Nama", "Prodi", "Golongan", "No Tagihan", "Semester", "Jatuh Tempo", "Tunggakan", "No HP"], rows.map((r) => [r.nim, r.nama, r.prodi, r.golongan, r.no_tagihan, r.semester, r.jatuh_tempo, Number(r.tunggakan), r.hp])));
  }
  if (jenis === "metode") {
    const rows = await rekapMetode(f);
    return responsCsv("penerimaan-per-metode.csv", keCsv(["Metode", "Transaksi", "Diterima"], rows.map((r) => [r.label, r.transaksi, Number(r.diterima)])));
  }
  const dim = jenis === "golongan" ? "golongan" : "prodi";
  const rows = await rekapPer(f, dim);
  return responsCsv(`penerimaan-per-${dim}.csv`, keCsv([dim === "prodi" ? "Prodi" : "Golongan", "Mahasiswa", "Tagihan", "Diterima", "Sisa"], rows.map((r) => [r.label, r.mahasiswa, Number(r.tagihan), Number(r.diterima), Number(r.sisa)])));
}

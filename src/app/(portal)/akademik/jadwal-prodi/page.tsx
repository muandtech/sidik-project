import type { Metadata } from "next";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { NAMA_HARI, getJadwalProdi, getTahunAktif, labelTA } from "@/lib/akademik";
import { queryOne } from "@/lib/db";
import { formatJam } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Jadwal Kuliah Prodi" };

export default async function JadwalProdiPage() {
  const user = await requireIzin("jadwal", "R");
  const ta = await getTahunAktif();
  const mhs = await queryOne<{ prodi_id: number; prodi: string }>(
    "SELECT m.prodi_id, CONCAT(p.jenjang, ' ', p.nama) AS prodi FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id WHERE m.id = ?",
    [user.mahasiswaId ?? 0],
  );
  const jadwal = ta && mhs ? await getJadwalProdi(mhs.prodi_id, ta.id) : [];
  const hari = [...new Set(jadwal.map((j) => j.hari))].sort();
  return (
    <>
      <PageHeader boxed title="Jadwal Kuliah Prodi" description={`${mhs?.prodi ?? ""}${ta ? ` · ${labelTA(ta)}` : ""} · seluruh kelas yang ditawarkan`} />
      {jadwal.length === 0 ? (
        <EmptyState>Belum ada kelas yang dipublikasikan.</EmptyState>
      ) : (
        hari.map((h) => (
          <Card key={h} className="mb-4">
            <CardHeader title={NAMA_HARI[h]} />
            <div className="overflow-x-auto p-4 pt-1 sm:px-5">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    <th scope="col" className="px-3 py-2">Jam</th>
                    <th scope="col" className="px-3 py-2">Mata Kuliah</th>
                    <th scope="col" className="px-3 py-2">Smt</th>
                    <th scope="col" className="px-3 py-2">Kelas</th>
                    <th scope="col" className="px-3 py-2">Ruang</th>
                    <th scope="col" className="px-3 py-2">Dosen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {jadwal
                    .filter((j) => j.hari === h)
                    .map((j) => (
                      <tr key={j.jadwal_id}>
                        <td className="px-3 py-2 whitespace-nowrap">{formatJam(j.jam_mulai)}–{formatJam(j.jam_selesai)}</td>
                        <td className="px-3 py-2 font-medium">{j.nama_mk} <span className="text-xs text-muted">({j.kode_mk})</span></td>
                        <td className="px-3 py-2">{j.semester}</td>
                        <td className="px-3 py-2">{j.kelas}</td>
                        <td className="px-3 py-2">{j.ruang ?? "-"}</td>
                        <td className="px-3 py-2 text-xs">{j.dosen ?? "-"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))
      )}
    </>
  );
}

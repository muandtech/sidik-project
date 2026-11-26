import type { Metadata } from "next";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { NAMA_HARI, getJadwalMahasiswa, getTahunAktif, labelTA } from "@/lib/akademik";
import { formatJam, hariIniWib } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Jadwal Kuliah" };

// FR-AK-11: jadwal kuliah pribadi mingguan dari KRS.
export default async function JadwalPage() {
  const user = await requireIzin("jadwal", "R");
  const ta = await getTahunAktif();
  const jadwal = ta ? await getJadwalMahasiswa(user.mahasiswaId ?? 0, ta.id) : [];
  const hariIni = hariIniWib();
  const hari = [...new Set(jadwal.map((j) => j.hari))].sort();
  return (
    <>
      <PageHeader boxed title="Jadwal Kuliah" description={ta ? `${labelTA(ta)} · dari KRS yang diajukan/disetujui` : "Belum ada semester aktif"} />
      {jadwal.length === 0 ? (
        <EmptyState>Belum ada jadwal. Isi KRS terlebih dahulu.</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {hari.map((h) => (
            <Card key={h} className={h === hariIni ? "border-brand" : ""}>
              <CardHeader title={NAMA_HARI[h]} action={h === hariIni ? <span className="text-xs font-semibold text-brand">Hari ini</span> : undefined} />
              <ul className="space-y-2 p-4 pt-1 sm:px-5">
                {jadwal
                  .filter((j) => j.hari === h)
                  .map((j) => (
                    <li key={j.jadwal_id} className="rounded-md border border-line bg-canvas/70 px-3 py-2">
                      <p className="text-xs font-semibold text-gray-600">
                        {formatJam(j.jam_mulai)}–{formatJam(j.jam_selesai)} · {j.ruang ?? "-"}
                      </p>
                      <p className="text-sm font-semibold">{j.nama_mk}</p>
                      <p className="text-xs text-muted">
                        {j.kode_mk} · kelas {j.kelas} · {j.sks} SKS · {j.dosen ?? "-"}
                      </p>
                    </li>
                  ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

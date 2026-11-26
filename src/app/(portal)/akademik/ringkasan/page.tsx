import type { Metadata } from "next";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Ringkasan Akademik" };

// Rekap IPK, IPS per semester, sebaran nilai, dan progres SKS menuju kelulusan.
export default async function RingkasanAkademikPage() {
  const user = await requireIzin("nilai", "R");
  const [riwayat, skala, pengaturan] = await Promise.all([getRiwayatNilai(user.mahasiswaId ?? 0), getSkalaNilai(), getPengaturan()]);
  const { perSemester, ipk, sksLulus, terbaik } = hitungIndeks(riwayat, skala);
  const target = Number(pengaturan.sks_lulus_minimal) || 144;
  const persen = Math.min(100, Math.round((sksLulus / target) * 100));
  const sebaran = skala.map((s) => ({ huruf: s.huruf, n: [...terbaik.values()].filter((t) => t.nilai_huruf === s.huruf).length }));
  const maksSebaran = Math.max(1, ...sebaran.map((s) => s.n));

  return (
    <>
      <PageHeader
        boxed
        title="Ringkasan Akademik"
        description="Dihitung dari nilai yang sudah dipublikasikan."
        actions={<ButtonLink href="/akademik/transkrip" variant="outline">Transkrip</ButtonLink>}
      />
      {perSemester.length === 0 ? (
        <EmptyState>Belum ada riwayat studi.</EmptyState>
      ) : (
        <>
          <section className="mb-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-white px-4 py-3.5">
              <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">IPK</p>
              <p className="mt-1 text-3xl font-bold">{ipk?.toFixed(2) ?? "-"}</p>
            </div>
            <div className="rounded-xl border border-line bg-white px-4 py-3.5 sm:col-span-2">
              <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">Progres SKS Kelulusan</p>
              <p className="mt-1 text-xl font-bold">
                {sksLulus} <span className="text-sm font-normal text-muted">dari {target} SKS ({persen}%)</span>
              </p>
              <div className="mt-2 h-2.5 rounded-full bg-canvas" role="progressbar" aria-valuenow={persen} aria-valuemin={0} aria-valuemax={100} aria-label="Progres SKS">
                <div className="h-2.5 rounded-full bg-brand" style={{ width: `${persen}%` }} />
              </div>
            </div>
          </section>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="IPS per Semester" />
              <ul className="space-y-2.5 p-4 pt-2 sm:p-5 sm:pt-2">
                {perSemester.map((s) => (
                  <li key={s.ta_kode} className="grid grid-cols-[120px_1fr_44px] items-center gap-3 text-sm">
                    <span className="text-muted">Smt {s.semester_ke}</span>
                    <span className="h-2.5 rounded-full bg-canvas">
                      <span className="block h-2.5 rounded-full bg-brand" style={{ width: `${((s.ips ?? 0) / 4) * 100}%` }} />
                    </span>
                    <span className="text-right font-semibold">{s.ips?.toFixed(2) ?? "–"}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Sebaran Nilai" />
              <ul className="space-y-2 p-4 pt-2 sm:p-5 sm:pt-2">
                {sebaran.map((s) => (
                  <li key={s.huruf} className="grid grid-cols-[32px_1fr_32px] items-center gap-3 text-sm">
                    <span className="font-semibold">{s.huruf}</span>
                    <span className="h-2.5 rounded-full bg-canvas">
                      <span className="block h-2.5 rounded-full bg-campus" style={{ width: `${(s.n / maksSebaran) * 100}%` }} />
                    </span>
                    <span className="text-right">{s.n}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

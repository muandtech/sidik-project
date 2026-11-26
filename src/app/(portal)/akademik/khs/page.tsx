import type { Metadata } from "next";
import Link from "next/link";
import { Printer } from "lucide-react";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Kartu Hasil Studi" };

// FR-AK-12 / BR-SD-06: KHS per semester dari nilai terpublikasi, IPS & IPK.
export default async function KhsPage({ searchParams }: PageProps<"/akademik/khs">) {
  const user = await requireIzin("nilai", "R");
  const params = await searchParams;
  const [riwayat, skala] = await Promise.all([getRiwayatNilai(user.mahasiswaId ?? 0), getSkalaNilai()]);
  const { perSemester, ipk, sksLulus } = hitungIndeks(riwayat, skala);
  if (perSemester.length === 0) {
    return (
      <>
        <PageHeader boxed title="Kartu Hasil Studi" />
        <EmptyState>Belum ada riwayat studi.</EmptyState>
      </>
    );
  }
  const pilih = perSemester.find((s) => s.ta_kode === params.ta) ?? perSemester.at(-1)!;
  const nilai = riwayat.filter((n) => n.ta_kode === pilih.ta_kode);
  const terbit = nilai.filter((n) => n.status === "dipublikasi");

  return (
    <>
      <PageHeader
        boxed
        title="Kartu Hasil Studi"
        description="Hanya nilai yang telah divalidasi dan dipublikasikan yang tampil dan dihitung."
        actions={
          terbit.length > 0 && (
            <ButtonLink href={`/akademik/khs/cetak?ta=${pilih.ta_kode}`} variant="outline">
              <Printer className="size-4" aria-hidden /> Cetak KHS
            </ButtonLink>
          )
        }
      />
      <section className="mb-5 grid grid-cols-3 gap-3">
        {[
          ["IPS Semester", pilih.ips?.toFixed(2) ?? "-"],
          ["IPK", ipk?.toFixed(2) ?? "-"],
          ["SKS Lulus", sksLulus],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-line bg-white px-4 py-3.5">
            <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">{l}</p>
            <p className="mt-1 text-2xl font-bold">{v}</p>
          </div>
        ))}
      </section>
      <nav aria-label="Pilih semester" className="mb-4 flex flex-wrap gap-2">
        {perSemester.map((s) => (
          <Link
            key={s.ta_kode}
            href={`?ta=${s.ta_kode}`}
            aria-current={s.ta_kode === pilih.ta_kode ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${s.ta_kode === pilih.ta_kode ? "border-brand bg-brand text-white" : "border-line bg-white hover:bg-canvas"}`}
          >
            Smt {s.semester_ke} · {s.label}
          </Link>
        ))}
      </nav>
      <Card>
        <CardHeader title={`Semester ${pilih.semester_ke} — ${pilih.label}`} />
        <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead>
              <tr className="bg-canvas text-[13px] font-semibold">
                <th scope="col" className="px-3 py-2.5">Kode</th>
                <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                <th scope="col" className="px-3 py-2.5 text-right">SKS</th>
                <th scope="col" className="px-3 py-2.5 text-center">Nilai</th>
                <th scope="col" className="px-3 py-2.5 text-right">Bobot</th>
                <th scope="col" className="px-3 py-2.5 text-right">Mutu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {nilai.map((n) => {
                const ok = n.status === "dipublikasi";
                return (
                  <tr key={n.krs_detail_id}>
                    <td className="px-3 py-2.5 text-xs">{n.kode_mk}</td>
                    <td className="px-3 py-2.5 font-medium">{n.nama_mk}</td>
                    <td className="px-3 py-2.5 text-right">{n.sks}</td>
                    <td className="px-3 py-2.5 text-center font-bold">{ok ? n.nilai_huruf : <span className="text-xs font-normal text-muted">Belum terbit</span>}</td>
                    <td className="px-3 py-2.5 text-right">{ok ? Number(n.bobot).toFixed(2) : "-"}</td>
                    <td className="px-3 py-2.5 text-right">{ok ? (Number(n.bobot) * n.sks).toFixed(2) : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line font-semibold">
                <td colSpan={2} className="px-3 py-2.5">Jumlah</td>
                <td className="px-3 py-2.5 text-right">{pilih.sks}</td>
                <td colSpan={2} className="px-3 py-2.5 text-right">IPS</td>
                <td className="px-3 py-2.5 text-right">{pilih.ips?.toFixed(2) ?? "-"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </>
  );
}

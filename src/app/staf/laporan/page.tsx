import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Field, inputClass } from "@/components/staf/form";
import { PrintButton } from "@/components/print-button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getDaftarTahunAkademik, labelTA } from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { formatRupiah } from "@/lib/format";
import { laporanPerProdi, sebaranIpk } from "@/lib/laporan-akademik";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Dashboard Eksekutif" };

function Batang({ nilai, maks, warna = "bg-brand" }: { nilai: number; maks: number; warna?: string }) {
  return (
    <span className="block h-2 rounded-full bg-canvas" aria-hidden>
      <span className={`block h-2 rounded-full ${warna}`} style={{ width: `${maks ? Math.min(100, (nilai / maks) * 100) : 0}%` }} />
    </span>
  );
}

// SD-S4-13: mahasiswa aktif per prodi, progres KRS, sebaran IPK, persentase pembayaran & tunggakan; filter & ekspor.
export default async function LaporanEksekutifPage({ searchParams }: PageProps<"/staf/laporan">) {
  const user = await requireIzin("laporan", "R");
  const params = await searchParams;
  const daftarTA = await getDaftarTahunAkademik();
  const ta = daftarTA.find((t) => String(t.id) === params.ta) ?? daftarTA.find((t) => t.aktif) ?? daftarTA[0];
  // Kaprodi hanya melihat prodinya sendiri ("R prodi").
  const prodiKaprodi = user.role === "kaprodi" ? ((await queryOne<{ id: number }>("SELECT id FROM prodi WHERE kaprodi_id = ?", [user.dosenId ?? 0]))?.id ?? -1) : null;
  const prodiId = prodiKaprodi ?? (Number(params.prodi) || null);
  const [rows, ipk, prodi] = ta
    ? await Promise.all([laporanPerProdi(ta.id, prodiId), sebaranIpk(prodiId), query<{ id: number; nama: string }>("SELECT id, CONCAT(jenjang, ' ', nama) AS nama FROM prodi WHERE aktif = 1 ORDER BY nama")])
    : [[], [], []];
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  const aktif = sum("aktif");
  const tagihan = sum("tagihan");
  const diterima = sum("diterima");
  const krsMasuk = sum("krs_disetujui") + sum("krs_menunggu");
  const maksIpk = Math.max(1, ...ipk.map((x) => Number(x.n)));

  return (
    <>
      <PageHeader boxed title="Dashboard Eksekutif" description={ta ? `${labelTA(ta)}${prodiId ? "" : " · semua prodi"}` : ""} actions={<PrintButton />} />
      {!ta ? <EmptyState>Belum ada tahun akademik.</EmptyState> : (
        <>
          <Card className="mb-5 print:hidden">
            <form method="get" className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:p-5">
              <Field label="Tahun akademik" htmlFor="lp-ta"><select id="lp-ta" name="ta" defaultValue={ta.id} className={inputClass}>{daftarTA.map((t) => <option key={t.id} value={t.id}>{labelTA(t)}</option>)}</select></Field>
              {prodiKaprodi === null && (
                <Field label="Prodi" htmlFor="lp-prodi"><select id="lp-prodi" name="prodi" defaultValue={prodiId ?? ""} className={inputClass}><option value="">Semua prodi</option>{prodi.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}</select></Field>
              )}
              <div className="flex items-end"><button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Terapkan</button></div>
              <div className="flex items-end"><a href={`/staf/laporan/ekspor?ta=${ta.id}${prodiId ? `&prodi=${prodiId}` : ""}`} className="inline-flex items-center gap-1 rounded-md border border-line px-3 py-2 text-[13px] font-semibold hover:bg-canvas"><Download className="size-4" aria-hidden /> Excel</a></div>
            </form>
          </Card>
          <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Mahasiswa Aktif", aktif, `${sum("cuti")} cuti`],
              ["Progres KRS", `${aktif ? Math.round((krsMasuk / aktif) * 100) : 0}%`, `${sum("krs_disetujui")} disetujui · ${sum("krs_menunggu")} menunggu PA`],
              ["Pembayaran UKT", `${tagihan ? Math.round((diterima / tagihan) * 100) : 0}%`, `${formatRupiah(diterima)} dari ${formatRupiah(tagihan)}`],
              ["Menunggak", sum("menunggak"), "tagihan lewat jatuh tempo"],
            ].map(([l, v, c]) => (
              <div key={String(l)} className="rounded-xl border border-line bg-white px-4 py-3.5">
                <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">{l}</p>
                <p className="mt-1 text-2xl font-bold">{v}</p>
                <p className="text-xs text-muted">{c}</p>
              </div>
            ))}
          </section>
          <div className="mb-5 grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title="Mahasiswa Aktif & KRS per Prodi" />
              <ul className="space-y-3 p-4 pt-2 text-sm sm:p-5 sm:pt-2">
                {rows.map((r) => (
                  <li key={r.prodi_id}>
                    <p className="flex justify-between"><span className="font-medium">{r.prodi}</span><span>{r.aktif} aktif · KRS {r.krs_disetujui + r.krs_menunggu}/{r.aktif}</span></p>
                    <Batang nilai={Number(r.krs_disetujui) + Number(r.krs_menunggu)} maks={Number(r.aktif)} />
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Sebaran IPK Mahasiswa Aktif" />
              <ul className="space-y-2.5 p-4 pt-2 sm:p-5 sm:pt-2">
                {ipk.map((x) => (
                  <li key={x.rentang} className="grid grid-cols-[90px_1fr_36px] items-center gap-3 text-sm">
                    <span className="text-muted">{x.rentang}</span><Batang nilai={Number(x.n)} maks={maksIpk} warna="bg-campus" /><span className="text-right font-semibold">{x.n}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <Card>
            <CardHeader title="Rincian per Prodi" />
            <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead><tr className="bg-canvas text-[13px] font-semibold">
                  <th scope="col" className="px-3 py-2">Prodi</th><th scope="col" className="px-3 py-2 text-right">Aktif</th><th scope="col" className="px-3 py-2 text-right">IPK rata²</th>
                  <th scope="col" className="px-3 py-2 text-right">IPK &lt; 2,5</th><th scope="col" className="px-3 py-2 text-right">Kelas (nilai terbit)</th><th scope="col" className="px-3 py-2 text-right">Kehadiran</th>
                  <th scope="col" className="px-3 py-2 text-right">Bayar</th><th scope="col" className="px-3 py-2 text-right">Menunggak</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.prodi_id}>
                      <td className="px-3 py-2">{r.prodi}</td><td className="px-3 py-2 text-right">{r.aktif}</td><td className="px-3 py-2 text-right">{r.ipk_rata ?? "-"}</td>
                      <td className="px-3 py-2 text-right">{r.ipk_bawah}</td><td className="px-3 py-2 text-right">{r.kelas} ({r.kelas_terpublikasi})</td>
                      <td className="px-3 py-2 text-right">{r.hadir_persen !== null ? `${r.hadir_persen}%` : "-"}</td>
                      <td className="px-3 py-2 text-right">{Number(r.tagihan) ? Math.round((Number(r.diterima) / Number(r.tagihan)) * 100) : 0}%</td>
                      <td className="px-3 py-2 text-right">{r.menunggak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}

import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Field, inputClass } from "@/components/staf/form";
import { PrintButton } from "@/components/print-button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { bacaFilter, daftarTunggakan, getOpsiLaporan, rekapMetode, rekapPer, type Rekap } from "@/lib/laporan-keuangan";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Laporan Keuangan" };

function TabelRekap({ judul, rows, ekspor }: { judul: string; rows: Rekap[]; ekspor: string }) {
  const total = rows.reduce((a, r) => ({ t: a.t + Number(r.tagihan), d: a.d + Number(r.diterima), s: a.s + Number(r.sisa) }), { t: 0, d: 0, s: 0 });
  return (
    <Card className="mb-5 break-inside-avoid">
      <CardHeader title={judul} action={<a href={ekspor} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline print:hidden"><Download className="size-3.5" aria-hidden /> Excel</a>} />
      <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
        {rows.length === 0 ? <EmptyState>Tidak ada data.</EmptyState> : (
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="bg-canvas text-[13px] font-semibold">
              <th scope="col" className="px-3 py-2">{judul.split(" ").at(-1)}</th><th scope="col" className="px-3 py-2 text-right">Mahasiswa</th>
              <th scope="col" className="px-3 py-2 text-right">Tagihan</th><th scope="col" className="px-3 py-2 text-right">Diterima</th>
              <th scope="col" className="px-3 py-2 text-right">Sisa</th><th scope="col" className="px-3 py-2 text-right">%</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="px-3 py-2">{r.label}</td><td className="px-3 py-2 text-right">{r.mahasiswa}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(r.tagihan)}</td><td className="px-3 py-2 text-right">{formatRupiah(r.diterima)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(r.sisa)}</td>
                  <td className="px-3 py-2 text-right">{Number(r.tagihan) ? Math.round((Number(r.diterima) / Number(r.tagihan)) * 100) : 0}%</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-line font-semibold">
              <td className="px-3 py-2">Total</td><td />
              <td className="px-3 py-2 text-right">{formatRupiah(total.t)}</td><td className="px-3 py-2 text-right">{formatRupiah(total.d)}</td>
              <td className="px-3 py-2 text-right">{formatRupiah(total.s)}</td><td className="px-3 py-2 text-right">{total.t ? Math.round((total.d / total.t) * 100) : 0}%</td>
            </tr></tfoot>
          </table>
        )}
      </div>
    </Card>
  );
}

// FR-KEU-14 / SD-S4-10: laporan penerimaan per prodi, golongan, metode, dan tunggakan; ekspor Excel/PDF.
export default async function LaporanKeuanganPage({ searchParams }: PageProps<"/admin-keuangan/laporan">) {
  await requireIzin("laporan", "R");
  const params = await searchParams;
  const f = bacaFilter(params);
  const [[semester, prodi, golongan], perProdi, perGolongan, perMetode, tunggakan] = await Promise.all([
    getOpsiLaporan(),
    rekapPer(f, "prodi"),
    rekapPer(f, "golongan"),
    rekapMetode(f),
    daftarTunggakan(f),
  ]);
  const qs = (jenis: string) => `/admin-keuangan/laporan/ekspor?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => typeof v === "string")) as Record<string, string>, jenis })}`;
  const sel = f.tahun ? `${f.tahun}|${f.periode}` : "";

  return (
    <>
      <PageHeader boxed title="Laporan Keuangan" description="Penerimaan dan tunggakan dari tagihan yang sudah terbit." actions={<PrintButton />} />
      <Card className="mb-5 print:hidden">
        <form method="get" className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:p-5">
          <Field label="Semester" htmlFor="lp-smt">
            <select id="lp-smt" name="semester" defaultValue={sel} className={inputClass}>
              <option value="">Semua semester</option>
              {semester.map((s) => <option key={`${s.tahun_akademik}|${s.periode}`} value={`${s.tahun_akademik}|${s.periode}`}>{s.periode} {s.tahun_akademik}</option>)}
            </select>
          </Field>
          <Field label="Prodi" htmlFor="lp-prodi">
            <select id="lp-prodi" name="prodi" defaultValue={f.prodiId || ""} className={inputClass}>
              <option value="">Semua prodi</option>
              {prodi.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
          </Field>
          <Field label="Golongan" htmlFor="lp-gol">
            <select id="lp-gol" name="golongan" defaultValue={f.golonganId || ""} className={inputClass}>
              <option value="">Semua golongan</option>
              {golongan.map((g) => <option key={g.id} value={g.id}>{g.kode}</option>)}
            </select>
          </Field>
          <div className="flex items-end"><button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Terapkan</button></div>
        </form>
      </Card>
      <TabelRekap judul="Penerimaan per Prodi" rows={perProdi} ekspor={qs("prodi")} />
      <TabelRekap judul="Penerimaan per Golongan" rows={perGolongan} ekspor={qs("golongan")} />
      <Card className="mb-5 break-inside-avoid">
        <CardHeader title="Penerimaan per Metode Bayar" action={<a href={qs("metode")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline print:hidden"><Download className="size-3.5" aria-hidden /> Excel</a>} />
        <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
          {perMetode.length === 0 && <li className="py-2 text-muted">Belum ada pembayaran.</li>}
          {perMetode.map((m) => <li key={m.label} className="flex justify-between py-2"><span>{m.label} <span className="text-xs text-muted">({m.transaksi} transaksi)</span></span><span className="font-semibold">{formatRupiah(m.diterima)}</span></li>)}
        </ul>
      </Card>
      <Card>
        <CardHeader title={`Daftar Tunggakan (${tunggakan.length})`} action={<a href={qs("tunggakan")} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline print:hidden"><Download className="size-3.5" aria-hidden /> Excel</a>} />
        <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
          {tunggakan.length === 0 ? <EmptyState>Tidak ada tunggakan.</EmptyState> : (
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead><tr className="bg-canvas text-[13px] font-semibold">
                <th scope="col" className="px-3 py-2">Mahasiswa</th><th scope="col" className="px-3 py-2">Prodi</th><th scope="col" className="px-3 py-2">Semester</th>
                <th scope="col" className="px-3 py-2">Jatuh Tempo Terlama</th><th scope="col" className="px-3 py-2 text-right">Tunggakan</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {tunggakan.map((t) => (
                  <tr key={t.no_tagihan}>
                    <td className="px-3 py-2"><span className="font-medium">{t.nama}</span> <span className="text-xs text-muted">{t.nim}</span></td>
                    <td className="px-3 py-2">{t.prodi}</td><td className="px-3 py-2">{t.semester}</td>
                    <td className="px-3 py-2 text-danger">{formatTanggal(t.jatuh_tempo)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatRupiah(t.tunggakan)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </>
  );
}

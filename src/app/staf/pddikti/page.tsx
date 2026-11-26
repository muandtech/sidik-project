import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getDaftarTahunAkademik, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { JENIS_PDDIKTI, siapkanEkspor, type JenisPddikti } from "@/lib/pddikti";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Ekspor PDDikti" };

// SD-S4-14: validasi & ekspor data format Neo Feeder (mahasiswa, kelas, KRS, nilai, AKM) dengan log error per data.
export default async function PddiktiPage({ searchParams }: PageProps<"/staf/pddikti">) {
  await requireIzin("master", "U");
  const params = await searchParams;
  const daftarTA = await getDaftarTahunAkademik();
  const ta = daftarTA.find((t) => String(t.id) === params.ta) ?? daftarTA.find((t) => t.aktif) ?? daftarTA[0];
  const jenis = (typeof params.jenis === "string" && params.jenis in JENIS_PDDIKTI ? params.jenis : null) as JenisPddikti | null;
  const [periksa, log] = await Promise.all([
    ta && jenis ? siapkanEkspor(jenis, ta) : Promise.resolve(null),
    query<{ id: number; jenis: JenisPddikti; ta: string; jumlah: number; jumlah_error: number; created_at: string; oleh: string | null }>(
      `SELECT e.id, e.jenis, t.kode AS ta, e.jumlah, e.jumlah_error, e.created_at, COALESCE(u.nama, u.username) AS oleh
         FROM pddikti_ekspor e JOIN tahun_akademik t ON t.id = e.tahun_akademik_id LEFT JOIN users u ON u.id = e.dibuat_oleh ORDER BY e.id DESC LIMIT 20`,
    ),
  ]);
  return (
    <>
      <PageHeader
        boxed
        title="Ekspor Data PDDikti"
        description="Berkas CSV berformat field Neo Feeder untuk diimpor ke aplikasi Feeder kampus. Sinkron langsung lewat Web Service Feeder dapat diaktifkan setelah akses Feeder tersedia."
      />
      {!ta ? <EmptyState>Belum ada tahun akademik.</EmptyState> : (
        <Card className="mb-5">
          <form method="get" className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:p-5">
            <Field label="Tahun akademik" htmlFor="pd-ta"><select id="pd-ta" name="ta" defaultValue={ta.id} className={inputClass}>{daftarTA.map((t) => <option key={t.id} value={t.id}>{labelTA(t)} ({t.kode})</option>)}</select></Field>
            <Field label="Data" htmlFor="pd-jenis"><select id="pd-jenis" name="jenis" defaultValue={jenis ?? "mahasiswa"} className={inputClass}>{Object.entries(JENIS_PDDIKTI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <div className="flex items-end"><button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Periksa Data</button></div>
          </form>
          {periksa && jenis && (
            <div className="border-t border-line p-4 sm:p-5">
              <p className="text-sm">
                <span className="font-semibold">{periksa.baris.length}</span> baris siap diekspor ·{" "}
                <span className={periksa.errors.length ? "font-semibold text-danger" : "text-success"}>{periksa.errors.length} masalah</span>
              </p>
              {periksa.errors.length > 0 && (
                <ul className="mt-2 max-h-56 overflow-y-auto rounded-md border border-red-200 bg-red-50 p-3 text-xs text-danger">
                  {periksa.errors.slice(0, 200).map((e, i) => <li key={i}>{e.data}: {e.pesan}</li>)}
                </ul>
              )}
              <a href={`/staf/pddikti/ekspor?ta=${ta.id}&jenis=${jenis}`} className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">
                <Download className="size-4" aria-hidden /> Unduh CSV {JENIS_PDDIKTI[jenis]}
              </a>
            </div>
          )}
        </Card>
      )}
      <Card>
        <CardHeader title="Log Ekspor" />
        <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
          {log.length === 0 && <li className="py-2 text-muted">Belum ada ekspor.</li>}
          {log.map((l) => <li key={l.id} className="py-2">{JENIS_PDDIKTI[l.jenis]} {l.ta} · {l.jumlah} baris · <span className={l.jumlah_error ? "text-danger" : "text-success"}>{l.jumlah_error} error</span> <span className="text-xs text-muted">· {l.oleh ?? "-"} · {formatTanggal(l.created_at, true)}</span></li>)}
        </ul>
      </Card>
    </>
  );
}

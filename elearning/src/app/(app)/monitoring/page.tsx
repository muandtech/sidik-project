import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Field, inputClass } from "@/components/form";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { laporanAktivitas } from "@/lib/laporan";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Monitoring" };

// FR-EL-23 / EL-S4-02: keaktifan kelas (materi, tugas, kuis, kehadiran) per prodi & semester; ekspor Excel.
export default async function MonitoringPage({ searchParams }: PageProps<"/monitoring">) {
  const user = await requireUser("kaprodi", "pimpinan", "admin");
  const sp = await searchParams;
  const [daftarTa, daftarProdi] = await Promise.all([
    query<{ t: string }>("SELECT DISTINCT tahun_akademik AS t FROM courses ORDER BY t DESC"),
    query<{ p: string }>("SELECT DISTINCT prodi AS p FROM courses ORDER BY p"),
  ]);
  const ta = typeof sp.ta === "string" ? sp.ta : daftarTa[0]?.t ?? "";
  const prodi = typeof sp.prodi === "string" ? sp.prodi : "";
  const rows = await laporanAktivitas(user, { ta, prodi });
  const kurangAktif = (r: (typeof rows)[number]) => r.materi + r.tugas + r.kuis < 3;
  return (
    <>
      <PageHeader boxed title="Monitoring Aktivitas Pembelajaran" description={user.role === "kaprodi" ? `Kelas prodi ${user.prodi ?? "-"} (baca saja)` : "Seluruh kelas (baca saja)"} />
      <Card className="mb-5">
        <form method="get" className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:p-5">
          <Field label="Tahun akademik" htmlFor="m-ta"><select id="m-ta" name="ta" defaultValue={ta} className={inputClass}>{daftarTa.map((t) => <option key={t.t} value={t.t}>{t.t}</option>)}</select></Field>
          {user.role !== "kaprodi" && <Field label="Prodi" htmlFor="m-prodi"><select id="m-prodi" name="prodi" defaultValue={prodi} className={inputClass}><option value="">Semua</option>{daftarProdi.map((p) => <option key={p.p} value={p.p}>{p.p}</option>)}</select></Field>}
          <div className="flex items-end"><button type="submit" className="rounded-md bg-campus px-4 py-2 text-[13px] font-semibold text-white hover:bg-campus-dark">Terapkan</button></div>
          <div className="flex items-end"><a href={`/monitoring/ekspor?ta=${ta}&prodi=${prodi}`} className="inline-flex items-center gap-1 rounded-md border border-line px-3 py-2 text-[13px] font-semibold hover:bg-canvas"><Download className="size-4" aria-hidden /> Excel</a></div>
        </form>
      </Card>
      <Card>
        {rows.length === 0 ? <div className="p-5"><EmptyState>Belum ada kelas.</EmptyState></div> : (
          <div className="overflow-x-auto p-4 sm:p-5">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead><tr className="bg-canvas text-[13px] font-semibold">
                <th scope="col" className="px-3 py-2">Kelas</th><th scope="col" className="px-3 py-2">Dosen</th><th scope="col" className="px-3 py-2 text-right">Peserta</th>
                <th scope="col" className="px-3 py-2 text-right">Materi</th><th scope="col" className="px-3 py-2 text-right">Tugas</th><th scope="col" className="px-3 py-2 text-right">Kuis</th>
                <th scope="col" className="px-3 py-2 text-right">Forum</th><th scope="col" className="px-3 py-2 text-right">Kehadiran</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className={kurangAktif(r) ? "bg-amber-50/70" : ""}>
                    <td className="px-3 py-2"><Link href={`/kelas/${r.id}`} className="font-semibold hover:text-campus">{r.nama_mk}</Link> <span className="text-xs text-muted">{r.kode_mk}-{r.nama_kelas} · {r.prodi}</span></td>
                    <td className="px-3 py-2 text-xs">{r.dosen ?? "-"}</td><td className="px-3 py-2 text-right">{r.peserta}</td>
                    <td className="px-3 py-2 text-right">{r.materi}</td><td className="px-3 py-2 text-right">{r.tugas}</td><td className="px-3 py-2 text-right">{r.kuis}</td>
                    <td className="px-3 py-2 text-right">{r.topik}</td><td className="px-3 py-2 text-right">{r.hadir_persen !== null ? `${r.hadir_persen}% (${r.pertemuan_terisi}p)` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">Baris kuning: kelas kurang aktif (materi + tugas + kuis &lt; 3).</p>
          </div>
        )}
      </Card>
    </>
  );
}

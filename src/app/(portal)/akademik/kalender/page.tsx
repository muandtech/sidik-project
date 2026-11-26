import type { Metadata } from "next";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { PERIODE, dalamPeriode, getTahunAktif, labelTA, type JenisPeriode } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggalPanjang, tanggalHariIniWib } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Kalender Akademik" };

const JENIS = { kegiatan: "Kegiatan", libur: "Libur", ujian: "Ujian", administrasi: "Administrasi", periode: "Periode Akademik" } as const;

// SD-S2-07: kalender tampil di portal mahasiswa (periode akademik + agenda tambahan BAAK).
export default async function KalenderPage() {
  await requireIzin("profil", "R");
  const ta = await getTahunAktif();
  if (!ta) {
    return (
      <>
        <PageHeader boxed title="Kalender Akademik" />
        <EmptyState>Belum ada semester aktif.</EmptyState>
      </>
    );
  }
  const agenda = await query<{ judul: string; mulai: string; selesai: string; jenis: keyof typeof JENIS }>(
    "SELECT judul, mulai, selesai, jenis FROM agenda_akademik WHERE tahun_akademik_id = ?",
    [ta.id],
  );
  const semua = [
    ...(Object.keys(PERIODE) as JenisPeriode[])
      .filter((j) => ta[PERIODE[j].mulai])
      .map((j) => ({ judul: PERIODE[j].label, mulai: ta[PERIODE[j].mulai]!, selesai: ta[PERIODE[j].selesai]!, jenis: "periode" as const, buka: dalamPeriode(ta, j) })),
    ...agenda.map((a) => ({ ...a, buka: false })),
  ].sort((a, b) => a.mulai.localeCompare(b.mulai));
  const hariIni = tanggalHariIniWib();

  return (
    <>
      <PageHeader boxed title="Kalender Akademik" description={labelTA(ta)} />
      <Card>
        <CardHeader title="Jadwal Kegiatan" />
        <ol className="relative space-y-0 p-4 pt-2 sm:p-5 sm:pt-2">
          {semua.map((a, i) => {
            const lewat = a.selesai.slice(0, 10) < hariIni;
            const berjalan = a.mulai.slice(0, 10) <= hariIni && hariIni <= a.selesai.slice(0, 10);
            return (
              <li key={i} className={`flex gap-4 border-l-2 py-2.5 pl-4 ${berjalan ? "border-brand" : "border-line"} ${lewat ? "opacity-60" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {a.judul}
                    {berjalan && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand uppercase">Berlangsung</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {formatTanggalPanjang(a.mulai)}
                    {a.selesai.slice(0, 10) !== a.mulai.slice(0, 10) && ` – ${formatTanggalPanjang(a.selesai)}`} · {JENIS[a.jenis]}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>
    </>
  );
}

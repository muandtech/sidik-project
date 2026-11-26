import type { Metadata } from "next";
import { ajukanCuti } from "@/app/actions/status";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getTahunAktif, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Cuti Akademik" };

const STATUS = { diajukan: ["Diproses BAAK", "bg-amber-50 text-amber-700"], disetujui: ["Disetujui", "bg-green-50 text-success"], ditolak: ["Ditolak", "bg-red-50 text-danger"] } as const;

// SD-S4-12: pengajuan cuti akademik; status cuti menutup KRS dan memakai tarif tagihan cuti.
export default async function CutiPage() {
  const user = await requireIzin("krs", "R");
  const [ta, riwayat] = await Promise.all([
    getTahunAktif(),
    query<{ id: number; alasan: string; status: keyof typeof STATUS; catatan: string | null; created_at: string; ta: string }>(
      `SELECT c.id, c.alasan, c.status, c.catatan, c.created_at, CONCAT(ta.periode, ' ', ta.tahun) AS ta
         FROM pengajuan_cuti c JOIN tahun_akademik ta ON ta.id = c.tahun_akademik_id WHERE c.mahasiswa_id = ? ORDER BY c.id DESC`,
      [user.mahasiswaId ?? 0],
    ),
  ]);
  return (
    <>
      <PageHeader boxed title="Cuti Akademik" description="Selama cuti, KRS tidak dapat diisi dan tagihan mengikuti tarif cuti." />
      {ta && (
        <Card className="mb-5">
          <CardHeader title={`Ajukan Cuti ${labelTA(ta)}`} />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <AksiForm action={ajukanCuti} tombol="Ajukan Cuti" resetSukses konfirmasi="Ajukan cuti akademik untuk semester ini?">
              <Field label="Alasan cuti" htmlFor="cuti-alasan">
                <textarea id="cuti-alasan" name="alasan" rows={4} required minLength={20} maxLength={2000} className={inputClass} />
              </Field>
            </AksiForm>
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Riwayat Pengajuan" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {riwayat.length === 0 ? <EmptyState>Belum ada pengajuan cuti.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {riwayat.map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span><span className="font-semibold">{r.ta}</span><span className="block text-xs text-muted">{formatTanggal(r.created_at, true)} · {r.alasan.slice(0, 120)}</span>{r.catatan && <span className="block text-xs">Catatan: {r.catatan}</span>}</span>
                  <span className={`h-fit rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

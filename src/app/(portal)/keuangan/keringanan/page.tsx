import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { KeringananForm } from "@/components/keuangan/keringanan-form";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Cicilan & Keringanan" };

const LABEL = { cicilan: "Cicilan", keringanan: "Keringanan UKT", dispensasi: "Dispensasi" } as const;
const STATUS = { diajukan: ["Diproses", "bg-amber-50 text-amber-700"], disetujui: ["Disetujui", "bg-green-50 text-success"], ditolak: ["Ditolak", "bg-red-50 text-danger"] } as const;

// SD-S4-08: pengajuan cicilan/keringanan/dispensasi dan pelacakan keputusannya.
export default async function KeringananMahasiswaPage() {
  const user = await requireIzin("keringanan", "R");
  const [tagihan, riwayat, pengaturan] = await Promise.all([
    query<{ id: number; semester_ke: number; periode: string; tahun_akademik: string; jumlah: string; dibayar: string; termin: number }>(
      `SELECT t.id, t.semester_ke, t.periode, t.tahun_akademik, t.jumlah, t.dibayar,
              (SELECT COUNT(*) FROM tagihan_termin tt WHERE tt.tagihan_id = t.id) AS termin
         FROM tagihan t WHERE t.mahasiswa_id = ? AND t.status_terbit = 'terbit' AND t.status <> 'lunas' ORDER BY t.semester_ke DESC`,
      [user.mahasiswaId ?? 0],
    ),
    query<{ id: number; jenis: keyof typeof LABEL; status: keyof typeof STATUS; catatan_keputusan: string | null; nominal_baru: string | null; created_at: string; semester_ke: number; periode: string }>(
      `SELECT p.id, p.jenis, p.status, p.catatan_keputusan, p.nominal_baru, p.created_at, t.semester_ke, t.periode
         FROM pengajuan_keringanan p JOIN tagihan t ON t.id = p.tagihan_id WHERE t.mahasiswa_id = ? ORDER BY p.created_at DESC`,
      [user.mahasiswaId ?? 0],
    ),
    getPengaturan(),
  ]);
  return (
    <>
      <PageHeader
        boxed
        title="Cicilan & Keringanan UKT"
        description="Ajukan cicilan, keringanan nominal, atau dispensasi bila mengalami kendala biaya."
        actions={<ButtonLink href="/keuangan" variant="plain"><ArrowLeft className="size-4" aria-hidden /> Tagihan</ButtonLink>}
      />
      <Card className="mb-5">
        <CardHeader title="Form Pengajuan" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <KeringananForm
            maksTermin={Number(pengaturan.cicilan_maks_termin) || 6}
            tagihan={tagihan.map((t) => ({
              id: t.id,
              label: `Sem. ${t.semester_ke} ${t.periode} ${t.tahun_akademik} · sisa ${formatRupiah(Number(t.jumlah) - Number(t.dibayar))}`,
              bisaCicil: Number(t.termin) === 0 && Number(t.dibayar) === 0,
            }))}
          />
        </div>
      </Card>
      <Card>
        <CardHeader title="Riwayat Pengajuan" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {riwayat.length === 0 ? (
            <EmptyState>Belum ada pengajuan.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {riwayat.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                  <span>
                    <span className="font-semibold">{LABEL[r.jenis]}</span> · Sem. {r.semester_ke} {r.periode}
                    <span className="block text-xs text-muted">Diajukan {formatTanggal(r.created_at, true)}</span>
                    {r.nominal_baru && <span className="block text-xs">Tagihan menjadi {formatRupiah(r.nominal_baru)}</span>}
                    {r.catatan_keputusan && <span className="block text-xs">Catatan: {r.catatan_keputusan}</span>}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

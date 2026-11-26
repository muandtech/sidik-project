import type { Metadata } from "next";
import Link from "next/link";
import { ajukanSurat } from "@/app/actions/surat";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Layanan Surat" };

const STATUS = {
  diajukan: ["Diajukan", "bg-gray-100 text-gray-600"],
  diproses: ["Diproses", "bg-amber-50 text-amber-700"],
  selesai: ["Selesai", "bg-green-50 text-success"],
  ditolak: ["Ditolak", "bg-red-50 text-danger"],
} as const;

// SD-S4-11: pengajuan surat online dan pelacakan status (diajukan → diproses → selesai/ditolak).
export default async function LayananSuratPage() {
  const user = await requireIzin("surat", "R");
  const [jenis, riwayat] = await Promise.all([
    query<{ id: number; nama: string; perlu_keperluan: number }>("SELECT id, nama, perlu_keperluan FROM jenis_surat WHERE aktif = 1 ORDER BY nama"),
    query<{ id: number; nama: string; keperluan: string | null; status: keyof typeof STATUS; nomor_surat: string | null; catatan: string | null; created_at: string; selesai_at: string | null }>(
      `SELECT ps.id, js.nama, ps.keperluan, ps.status, ps.nomor_surat, ps.catatan, ps.created_at, ps.selesai_at
         FROM pengajuan_surat ps JOIN jenis_surat js ON js.id = ps.jenis_surat_id WHERE ps.mahasiswa_id = ? ORDER BY ps.id DESC`,
      [user.mahasiswaId ?? 0],
    ),
  ]);
  return (
    <>
      <PageHeader boxed title="Layanan Surat" description="Ajukan surat keterangan secara online; surat terbit dalam PDF bernomor dengan QR verifikasi." />
      <Card className="mb-5">
        <CardHeader title="Ajukan Surat" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <AksiForm action={ajukanSurat} tombol="Ajukan" resetSukses>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Jenis surat" htmlFor="sr-jenis">
                <select id="sr-jenis" name="jenis_surat_id" required className={inputClass}>
                  {jenis.map((j) => <option key={j.id} value={j.id}>{j.nama}</option>)}
                </select>
              </Field>
              <Field label="Keperluan" htmlFor="sr-keperluan" bantuan="Contoh: persyaratan beasiswa, tunjangan orang tua PNS">
                <input id="sr-keperluan" name="keperluan" maxLength={255} className={inputClass} />
              </Field>
            </div>
          </AksiForm>
        </div>
      </Card>
      <Card>
        <CardHeader title="Status Pengajuan" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {riwayat.length === 0 ? (
            <EmptyState>Belum ada pengajuan surat.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {riwayat.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <span>
                    <span className="font-semibold">{r.nama}</span>
                    <span className="block text-xs text-muted">
                      {r.keperluan ?? "-"} · diajukan {formatTanggal(r.created_at, true)}
                      {r.nomor_surat && ` · No. ${r.nomor_surat}`}
                    </span>
                    {r.catatan && <span className="block text-xs">Catatan BAAK: {r.catatan}</span>}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                    {r.status === "selesai" && <Link href={`/layanan/surat/${r.id}/cetak`} className="text-[13px] font-semibold text-brand hover:underline">Unduh PDF</Link>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

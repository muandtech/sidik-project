import type { Metadata } from "next";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { AuthHalaman } from "@/components/auth/auth-halaman";
import { formatTanggal } from "@/lib/format";
import { getDokumen } from "@/lib/verifikasi";

export const metadata: Metadata = { title: "Verifikasi Dokumen" };

const LABEL: Record<string, string> = {
  ipk: "IPK",
  sks: "SKS lulus",
  semester: "Semester",
  ips: "IPS",
  nomor: "Nomor",
  jumlah: "Jumlah",
  prodi: "Program studi",
  tanggal: "Tanggal",
  status: "Status",
};

// Halaman publik untuk memeriksa keaslian dokumen yang diterbitkan SIDIK.
export default async function VerifikasiPage({ params }: PageProps<"/verifikasi/[kode]">) {
  const { kode } = await params;
  const dok = /^[A-Z0-9]{12}$/i.test(kode) ? await getDokumen(kode) : null;
  const ringkasan = dok ? (JSON.parse(dok.ringkasan) as Record<string, unknown>) : {};
  return (
    <AuthHalaman judul="Verifikasi Dokumen" deskripsi={`Kode ${kode.toUpperCase()}`}>
      {dok ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2.5 font-semibold text-success">
            <ShieldCheck className="size-5" aria-hidden /> Dokumen asli diterbitkan SIDIK
          </p>
          <dl className="divide-y divide-line">
            {(
              [
                ["Jenis dokumen", dok.jenis],
                ["Pemilik", dok.pemilik],
                ...Object.entries(ringkasan).map(([k, v]) => [LABEL[k] ?? k, String(v)]),
                ["Pertama diterbitkan", formatTanggal(dok.created_at, true)],
              ] as [string, string][]
            ).map(([l, v]) => (
              <div key={l} className="grid grid-cols-[130px_1fr] gap-2 py-1.5">
                <dt className="text-muted">{l}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-danger">
          <CircleAlert className="size-5" aria-hidden /> Kode tidak terdaftar. Dokumen tidak dapat diverifikasi.
        </p>
      )}
    </AuthHalaman>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { TabelKonfirmasi } from "@/components/keuangan/tabel-konfirmasi";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { getKonfirmasiAdmin, type StatusKonfirmasi } from "@/lib/konfirmasi";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Konfirmasi Pembayaran" };

const FILTER: { value: StatusKonfirmasi | ""; label: string }[] = [
  { value: "menunggu", label: "Menunggu" },
  { value: "diterima", label: "Diterima" },
  { value: "ditolak", label: "Ditolak" },
  { value: "", label: "Semua" },
];

function satu(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

// Antrean bukti transfer dari mahasiswa (FR-KEU-07). Menerima = ACC lunas dengan data transfer dari konfirmasi.
export default async function KonfirmasiAdminPage({ searchParams }: PageProps<"/admin-keuangan/konfirmasi">) {
  await requireUser("keuangan");
  const params = await searchParams;
  const status = FILTER.find((f) => f.value === satu(params.status) && "status" in params)?.value ?? "menunggu";
  const daftar = await getKonfirmasiAdmin(status);

  return (
    <>
      <PageHeader
        boxed
        title="Konfirmasi Pembayaran"
        description="Bukti transfer yang dikirim mahasiswa. Periksa bukti dan mutasi rekening, lalu terima (otomatis ACC lunas dan kuitansi terbit) atau tolak dengan alasan."
      />

      <Card>
        <nav aria-label="Filter status" className="flex flex-wrap gap-2 border-b border-line p-4 sm:px-5">
          {FILTER.map((f) => (
            <Link
              key={f.label}
              href={`/admin-keuangan/konfirmasi?status=${f.value}`}
              aria-current={f.value === status ? "page" : undefined}
              className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${
                f.value === status ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:bg-canvas"
              }`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <div className="p-4 sm:p-5">
          {daftar.length === 0 ? (
            <EmptyState>
              {status === "menunggu" ? "Tidak ada konfirmasi yang menunggu verifikasi." : "Belum ada konfirmasi."}
            </EmptyState>
          ) : (
            <TabelKonfirmasi daftar={daftar} />
          )}
        </div>
      </Card>
    </>
  );
}

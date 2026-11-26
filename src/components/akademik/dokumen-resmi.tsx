import Image from "next/image";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { ButtonLink } from "@/components/ui";
import { formatTanggalPanjang, tanggalHariIniWib } from "@/lib/format";
import type { Pengaturan } from "@/lib/konfigurasi";

/** Kerangka dokumen akademik resmi siap cetak: kop, isi, tanda tangan pejabat, dan QR verifikasi. */
export function DokumenResmi({
  pengaturan,
  judul,
  kembali,
  verifikasi,
  children,
}: {
  pengaturan: Pengaturan;
  judul: string;
  kembali: { href: string; label: string };
  verifikasi?: { kode: string; qr: string };
  children: ReactNode;
}) {
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <ButtonLink href={kembali.href} variant="plain">
          <ArrowLeft className="size-4" aria-hidden /> {kembali.label}
        </ButtonLink>
        <PrintButton />
      </div>
      <article className="mx-auto max-w-4xl rounded-xl border border-line bg-white p-5 text-[13px] sm:p-8 print:max-w-none print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-3">
          <Image src={pengaturan.logo} alt="" width={64} height={64} />
          <div className="min-w-0">
            <p className="text-lg font-bold uppercase">{pengaturan.nama_institusi}</p>
            <p className="text-xs text-gray-600">{pengaturan.alamat_institusi}</p>
            <p className="text-xs text-gray-600">{pengaturan.kontak_institusi}</p>
          </div>
        </header>
        <h1 className="mt-5 text-center text-base font-bold tracking-wide uppercase">{judul}</h1>
        <div className="mt-4">{children}</div>
        <footer className="mt-8 flex items-end justify-between gap-6">
          <div className="flex items-end gap-3">
            {verifikasi && (
              <>
                <span className="block size-20 shrink-0 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: verifikasi.qr }} />
                <p className="text-[11px] text-gray-600">
                  Kode verifikasi: <span className="font-mono font-semibold text-ink">{verifikasi.kode}</span>
                  <br />
                  Pindai QR atau buka /verifikasi/{verifikasi.kode}
                </p>
              </>
            )}
          </div>
          <div className="text-center text-[13px]">
            <p>
              {pengaturan.kota_institusi}, {formatTanggalPanjang(tanggalHariIniWib())}
            </p>
            <p>{pengaturan.pejabat_akademik_jabatan}</p>
            <div className="h-16" />
            <p className="font-semibold underline">{pengaturan.pejabat_akademik_nama}</p>
            <p>NIP/NIDN. {pengaturan.pejabat_akademik_nip}</p>
          </div>
        </footer>
      </article>
    </>
  );
}

export function IdentitasMahasiswa({ baris }: { baris: [string, string][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
      {baris.map(([l, v]) => (
        <div key={l} className="grid grid-cols-[120px_1fr] gap-2">
          <dt className="text-gray-600">{l}</dt>
          <dd className="font-medium">: {v}</dd>
        </div>
      ))}
    </dl>
  );
}

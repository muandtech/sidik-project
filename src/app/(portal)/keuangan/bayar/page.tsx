import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, CircleCheck } from "lucide-react";
import { BuatPembayaranForm, SimulasiBayarForm } from "@/components/keuangan/bayar-form";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { getFiturHref } from "@/lib/konfigurasi";
import { BANK, getGateway } from "@/lib/pembayaran/gateway";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Bayar Tagihan" };

const INSTRUKSI: Record<string, string[]> = {
  bca: ["Buka BCA mobile / KlikBCA / ATM BCA.", "Pilih m-Transfer → BCA Virtual Account.", "Masukkan nomor VA, periksa nama & nominal, lalu konfirmasi."],
  bni: ["Buka BNI Mobile Banking / ATM BNI.", "Pilih Transfer → Virtual Account Billing.", "Masukkan nomor VA lalu konfirmasi."],
  bri: ["Buka BRImo / ATM BRI.", "Pilih Pembayaran → BRIVA.", "Masukkan nomor VA lalu konfirmasi."],
  permata: ["Buka PermataMobile X / ATM Permata.", "Pilih Pembayaran Tagihan → Virtual Account.", "Masukkan nomor VA lalu konfirmasi."],
};

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S4-04: bayar UKT via VA multi-bank atau QRIS; status otomatis lunas setelah callback terverifikasi.
export default async function BayarPage({ searchParams }: PageProps<"/keuangan/bayar">) {
  const user = await requireIzin("tagihan", "R");
  const params = await searchParams;
  const jenis = satu(params.termin) ? "termin" : "tagihan";
  const id = Number(satu(params.termin) || satu(params.tagihan));
  const target = Number.isInteger(id)
    ? await queryOne<{ tagihan_id: number; termin_id: number | null; label: string; jumlah: string; jatuh_tempo: string; lunas: number }>(
        jenis === "termin"
          ? `SELECT t.id AS tagihan_id, tt.id AS termin_id, CONCAT('Cicilan ', tt.termin_ke, ' · ', t.periode, ' ', t.tahun_akademik) AS label,
                    tt.jumlah, tt.jatuh_tempo, tt.status = 'lunas' AS lunas
               FROM tagihan_termin tt JOIN tagihan t ON t.id = tt.tagihan_id WHERE tt.id = ? AND t.mahasiswa_id = ? AND t.status_terbit = 'terbit'`
          : `SELECT t.id AS tagihan_id, NULL AS termin_id, CONCAT(t.jenis_pembayaran, ' · ', t.periode, ' ', t.tahun_akademik) AS label,
                    t.jumlah - t.dibayar AS jumlah, t.jatuh_tempo, t.status = 'lunas' AS lunas
               FROM tagihan t WHERE t.id = ? AND t.mahasiswa_id = ? AND t.status_terbit = 'terbit'`,
        [id, user.mahasiswaId ?? 0],
      )
    : null;
  if (!target) {
    return (
      <>
        <PageHeader boxed title="Bayar Tagihan" />
        <EmptyState>Pilih tagihan dari halaman Tagihan & Pembayaran.</EmptyState>
      </>
    );
  }
  const gateway = getGateway();
  const [aktif, konfirmasiHref] = await Promise.all([
    query<{ order_id: string; metode: "va" | "qris"; bank: string | null; nomor_va: string | null; qris_string: string | null; jumlah: string; expires_at: string }>(
      `SELECT order_id, metode, bank, nomor_va, qris_string, jumlah, expires_at FROM pembayaran_online
        WHERE tagihan_id = ? AND termin_id <=> ? AND status = 'menunggu' AND expires_at > NOW() ORDER BY id DESC`,
      [target.tagihan_id, target.termin_id],
    ),
    getFiturHref("konfirmasi-pembayaran"),
  ]);
  const qr = await Promise.all(
    aktif.map((a) => (a.qris_string && !a.qris_string.startsWith("http") ? QRCode.toString(a.qris_string, { type: "svg", margin: 1, width: 220 }) : null)),
  );
  const sasaran = target.termin_id ? `termin-${target.termin_id}` : `tagihan-${target.tagihan_id}`;

  return (
    <>
      <PageHeader
        boxed
        title="Bayar Tagihan"
        description={`${target.label} · ${formatRupiah(target.jumlah)} · jatuh tempo ${formatTanggal(target.jatuh_tempo)}`}
        actions={<ButtonLink href="/keuangan" variant="plain"><ArrowLeft className="size-4" aria-hidden /> Tagihan</ButtonLink>}
      />
      {target.lunas ? (
        <p className="flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 font-semibold text-success">
          <CircleCheck className="size-5" aria-hidden /> Tagihan ini sudah lunas. Kuitansi tersedia di halaman Tagihan & Pembayaran.
        </p>
      ) : (
        <>
          {gateway.sandbox && (
            <p className="mb-4 rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Mode sandbox ({gateway.nama}) — transaksi tidak memotong saldo sungguhan.
            </p>
          )}
          {aktif.map((a, i) => (
            <Card key={a.order_id} className="mb-5">
              <CardHeader title={a.metode === "va" ? `Virtual Account ${BANK[a.bank as keyof typeof BANK] ?? ""}` : "QRIS"} action={<span className="text-xs text-muted">Berlaku s.d. {formatTanggal(a.expires_at, true)}</span>} />
              <div className="grid gap-5 p-4 pt-2 sm:p-5 sm:pt-2 md:grid-cols-2">
                <div>
                  {a.metode === "va" ? (
                    <>
                      <p className="text-xs text-muted">Nomor Virtual Account</p>
                      <p className="font-mono text-2xl font-bold tracking-wider select-all">{a.nomor_va}</p>
                    </>
                  ) : qr[i] ? (
                    <span className="block size-56 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr[i]! }} />
                  ) : (
                    <a href={a.qris_string ?? "#"} target="_blank" rel="noopener" className="font-semibold text-brand underline">Buka kode QRIS</a>
                  )}
                  <p className="mt-2 text-sm">Jumlah: <span className="font-bold">{formatRupiah(a.jumlah)}</span> (harus persis)</p>
                  <p className="text-xs text-muted">Order {a.order_id}</p>
                  {gateway.nama === "simulator" && <div className="mt-3"><SimulasiBayarForm orderId={a.order_id} /></div>}
                </div>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
                  {(a.metode === "va" ? INSTRUKSI[a.bank ?? "bca"] : ["Buka aplikasi m-banking atau e-wallet yang mendukung QRIS.", "Pindai kode QR di samping.", "Periksa nominal lalu konfirmasi pembayaran."]).map((l) => <li key={l}>{l}</li>)}
                  <li>Status tagihan berubah menjadi Lunas otomatis setelah pembayaran diterima, kuitansi terbit, dan akses KRS terbuka.</li>
                </ol>
              </div>
            </Card>
          ))}
          <Card>
            <CardHeader title={aktif.length ? "Buat Kode Pembayaran Lain" : "Pilih Metode Pembayaran"} />
            <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
              <BuatPembayaranForm sasaran={sasaran} bank={BANK} />
              {konfirmasiHref && (
                <p className="text-xs text-muted">
                  Sudah transfer manual ke rekening kampus?{" "}
                  <Link href={`${konfirmasiHref}?${target.termin_id ? `termin=${target.termin_id}` : `tagihan=${target.tagihan_id}`}`} className="font-semibold text-brand hover:underline">
                    Kirim konfirmasi pembayaran manual
                  </Link>
                </p>
              )}
            </div>
          </Card>
        </>
      )}
    </>
  );
}

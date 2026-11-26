import type { Metadata } from "next";
import { ArrowLeft, Landmark } from "lucide-react";
import { KonfirmasiForm, type PilihanSasaran } from "@/components/keuangan/konfirmasi-form";
import { KonfirmasiBadge } from "@/components/keuangan/status";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { TIPE_BUKTI_DITERIMA } from "@/lib/bukti-bayar";
import { getMahasiswa, getTagihanList, getTerminMahasiswa } from "@/lib/data";
import { formatBulan, formatRupiah, formatTanggal, tanggalHariIniWib } from "@/lib/format";
import { getKonfirmasiMahasiswa, labelSasaran } from "@/lib/konfirmasi";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Konfirmasi Pembayaran" };

function satu(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

// FR-KEU-07: mahasiswa mengunggah bukti transfer, lalu Admin Keuangan memverifikasi.
export default async function KonfirmasiPembayaranPage({ searchParams }: PageProps<"/keuangan/konfirmasi">) {
  const user = await requireUser("mahasiswa");
  const mhs = (await getMahasiswa(user.userId))!;
  const [params, tagihan, termin, riwayat, pengaturan] = await Promise.all([
    searchParams,
    getTagihanList(mhs.id),
    getTerminMahasiswa(mhs.id),
    getKonfirmasiMahasiswa(mhs.id),
    getPengaturan(),
  ]);

  const menunggu = new Set(
    riwayat.filter((k) => k.status === "menunggu").map((k) => (k.termin_id ? `termin-${k.termin_id}` : `tagihan-${k.tagihan_id}`)),
  );
  // Tagihan terlama lebih dulu, sehingga cicilan yang paling mendesak muncul paling atas.
  const pilihan: PilihanSasaran[] = [...tagihan].reverse().flatMap((t) => {
    const semester = `Sem. ${t.semester_ke} ${t.periode} ${t.tahun_akademik}`;
    if (t.jumlah_termin > 0) {
      return termin
        .filter((tt) => tt.tagihan_id === t.id && tt.status !== "lunas")
        .map((tt) => ({
          value: `termin-${tt.id}`,
          label: `Cicilan ${formatBulan(tt.jatuh_tempo)} (Termin ${tt.termin_ke}) · ${semester}`,
          jumlah: tt.jumlah,
          menunggu: menunggu.has(`termin-${tt.id}`),
        }));
    }
    if (t.status === "lunas") return [];
    return [
      {
        value: `tagihan-${t.id}`,
        label: `${t.jenis_pembayaran} ${semester}`,
        jumlah: String(Number(t.jumlah) - Number(t.dibayar)),
        menunggu: menunggu.has(`tagihan-${t.id}`),
      },
    ];
  });

  // Tombol "Bayar" di halaman Keuangan mengirim ?termin=<id> atau ?tagihan=<id>.
  const diminta = satu(params.termin) ? `termin-${satu(params.termin)}` : `tagihan-${satu(params.tagihan)}`;
  const awal = pilihan.find((p) => p.value === diminta && !p.menunggu)?.value ?? pilihan.find((p) => !p.menunggu)?.value ?? "";

  const rekening = (pengaturan.konfirmasi_rekening_tujuan ?? "").split("\n").map((r) => r.trim()).filter(Boolean);
  const metodeBayar = (pengaturan.konfirmasi_metode_bayar ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  const maksMb = Number(pengaturan.konfirmasi_maks_berkas_mb) || 2;

  return (
    <>
      <PageHeader
        boxed
        title="Konfirmasi Pembayaran"
        description="Kirim bukti transfer UKT agar pembayaran Anda diverifikasi Bagian Keuangan."
        actions={
          <ButtonLink href="/keuangan" variant="plain">
            <ArrowLeft className="size-4" aria-hidden /> Tagihan & Pembayaran
          </ButtonLink>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="Form Konfirmasi" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <KonfirmasiForm
              // Remount hanya bila tautan "Bayar" lain dibuka; bukan saat pilihan awal bergeser setelah terkirim.
              key={diminta}
              pilihan={pilihan}
              awal={awal}
              metodeBayar={metodeBayar}
              hariIni={tanggalHariIniWib()}
              maksMb={maksMb}
              accept={TIPE_BUKTI_DITERIMA}
              namaMahasiswa={mhs.nama}
            />
          </div>
        </Card>

        {/* Di layar kecil rekening tujuan tampil sebelum form, karena dibutuhkan sebelum transfer. */}
        <div className="order-first space-y-5 lg:order-none">
          <Card>
            <CardHeader title="Rekening Tujuan" />
            <ul className="space-y-2 p-4 pt-2 sm:p-5 sm:pt-2">
              {rekening.map((r) => (
                <li key={r} className="flex items-start gap-2.5 rounded-lg bg-brand-soft px-3 py-2.5 text-sm">
                  <Landmark className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                  <span className="break-words">{r}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Alur Verifikasi" />
            <ol className="list-decimal space-y-1.5 p-4 pt-2 pl-9 text-sm text-gray-600 sm:p-5 sm:pt-2 sm:pl-10">
              <li>Transfer sesuai jumlah tagihan atau cicilan.</li>
              <li>Kirim form ini beserta bukti transfer.</li>
              <li>Bagian Keuangan memeriksa bukti, biasanya kurang dari 1 hari kerja.</li>
              <li>Bila diterima, status menjadi Lunas dan kuitansi dapat diunduh. Bila ditolak, alasannya tampil di riwayat dan Anda dapat mengirim ulang.</li>
            </ol>
          </Card>
        </div>
      </div>

      <Card className="mt-5">
        <CardHeader title="Riwayat Konfirmasi" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {riwayat.length === 0 ? (
            <EmptyState>Belum ada konfirmasi pembayaran yang dikirim.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold text-ink">
                    <th scope="col" className="px-3 py-3">Dikirim</th>
                    <th scope="col" className="px-3 py-3">Tagihan</th>
                    <th scope="col" className="px-3 py-3 text-right">Jumlah</th>
                    <th scope="col" className="px-3 py-3">Transfer</th>
                    <th scope="col" className="px-3 py-3">Status</th>
                    <th scope="col" className="px-3 py-3 text-right">Bukti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line border-b border-line">
                  {riwayat.map((k) => (
                    <tr key={k.id} className="align-top">
                      <td className="px-3 py-3 whitespace-nowrap text-gray-600">{formatTanggal(k.created_at, true)}</td>
                      <td className="px-3 py-3 font-semibold">{labelSasaran(k)}</td>
                      <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">{formatRupiah(k.jumlah)}</td>
                      <td className="px-3 py-3 text-gray-600">
                        {formatTanggal(k.tanggal_transfer)} · {k.metode_bayar}
                        <span className="block text-xs text-muted">
                          {k.bank_pengirim} a.n. {k.nama_pengirim}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <KonfirmasiBadge status={k.status} />
                        {k.status === "ditolak" && k.alasan_tolak && (
                          <span className="mt-1 block max-w-60 text-xs text-danger">Alasan: {k.alasan_tolak}</span>
                        )}
                        {k.diproses_at && (
                          <span className="mt-1 block text-xs text-muted">{formatTanggal(k.diproses_at, true)}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <a
                          href={`/api/bukti-bayar/${k.id}`}
                          target="_blank"
                          rel="noopener"
                          className="font-semibold whitespace-nowrap text-brand hover:underline"
                        >
                          Lihat
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}

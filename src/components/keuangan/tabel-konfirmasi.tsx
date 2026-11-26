import Link from "next/link";
import { ProsesKonfirmasiForm } from "@/components/keuangan/aksi-tagihan";
import { KonfirmasiBadge } from "@/components/keuangan/status";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { labelSasaran, type KonfirmasiAdmin } from "@/lib/konfirmasi";

/** Tabel konfirmasi; dipakai juga di halaman Kelola Tagihan. */
export function TabelKonfirmasi({ daftar, tampilkanMahasiswa = true }: { daftar: KonfirmasiAdmin[]; tampilkanMahasiswa?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead>
          <tr className="bg-canvas text-[13px] font-semibold text-ink">
            {tampilkanMahasiswa && <th scope="col" className="px-3 py-3">Mahasiswa</th>}
            <th scope="col" className="px-3 py-3">Tagihan</th>
            <th scope="col" className="px-3 py-3 text-right">Jumlah</th>
            <th scope="col" className="px-3 py-3">Transfer</th>
            <th scope="col" className="px-3 py-3">Bukti</th>
            <th scope="col" className="px-3 py-3">Status / Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-b border-line">
          {daftar.map((k) => (
            <tr key={k.id} className="align-top">
              {tampilkanMahasiswa && (
                <td className="px-3 py-3">
                  <Link href={`/admin-keuangan/tagihan/${k.tagihan_id}`} className="font-semibold hover:text-brand hover:underline">
                    {k.nama}
                  </Link>
                  <p className="text-xs text-muted">
                    {k.nim} · {k.jenjang} {k.prodi}
                  </p>
                </td>
              )}
              <td className="px-3 py-3">
                <p className="font-semibold">{labelSasaran(k)}</p>
                <p className="text-xs text-muted">
                  #{k.id} · dikirim {formatTanggal(k.created_at, true)}
                </p>
              </td>
              <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">{formatRupiah(k.jumlah)}</td>
              <td className="px-3 py-3">
                {formatTanggal(k.tanggal_transfer)} · {k.metode_bayar}
                <span className="block text-xs text-muted">
                  {k.bank_pengirim} a.n. {k.nama_pengirim}
                </span>
                {k.catatan && <span className="mt-1 block max-w-56 text-xs text-gray-600">“{k.catatan}”</span>}
              </td>
              <td className="px-3 py-3">
                <a
                  href={`/api/bukti-bayar/${k.id}`}
                  target="_blank"
                  rel="noopener"
                  className="font-semibold whitespace-nowrap text-brand hover:underline"
                >
                  Buka bukti
                </a>
                <span className="block max-w-40 truncate text-xs text-muted" title={k.berkas_nama_asli}>
                  {k.berkas_nama_asli}
                </span>
              </td>
              <td className="px-3 py-3">
                {k.status === "menunggu" ? (
                  <ProsesKonfirmasiForm konfirmasiId={k.id} label={`Konfirmasi ${k.nama} ${labelSasaran(k)}`} />
                ) : (
                  <>
                    <KonfirmasiBadge status={k.status} />
                    <span className="mt-1 block text-xs text-muted">
                      {k.diproses_oleh_nama ?? "-"} · {formatTanggal(k.diproses_at, true)}
                    </span>
                    {k.alasan_tolak && <span className="mt-1 block max-w-60 text-xs text-danger">Alasan: {k.alasan_tolak}</span>}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

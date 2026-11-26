import { notFound } from "next/navigation";
import { DokumenResmi } from "@/components/akademik/dokumen-resmi";
import { queryOne } from "@/lib/db";
import { formatTanggalPanjang } from "@/lib/format";
import { getPengaturan } from "@/lib/konfigurasi";
import { terbitkanKode } from "@/lib/verifikasi";

/** Surat terbit siap cetak/PDF dengan nomor, tanda tangan pejabat, dan QR verifikasi (FR-LAY-07). */
export async function SuratCetak({ id, mahasiswaId, kembali }: { id: number; mahasiswaId?: number; kembali: string }) {
  const s = await queryOne<{ nomor_surat: string; isi_final: string; nama_surat: string; nama: string; nim: string; selesai_at: string }>(
    `SELECT ps.nomor_surat, ps.isi_final, js.nama AS nama_surat, m.nama, m.nim, ps.selesai_at
       FROM pengajuan_surat ps JOIN jenis_surat js ON js.id = ps.jenis_surat_id JOIN mahasiswa m ON m.id = ps.mahasiswa_id
      WHERE ps.id = ? AND ps.status = 'selesai' ${mahasiswaId ? "AND ps.mahasiswa_id = ?" : ""}`,
    mahasiswaId ? [id, mahasiswaId] : [id],
  );
  if (!s) notFound();
  const [pengaturan, verifikasi] = await Promise.all([
    getPengaturan(),
    terbitkanKode(s.nama_surat, `${s.nama} (${s.nim})`, { nomor: s.nomor_surat, tanggal: formatTanggalPanjang(s.selesai_at) }),
  ]);
  return (
    <DokumenResmi pengaturan={pengaturan} judul={s.nama_surat} kembali={{ href: kembali, label: "Kembali" }} verifikasi={verifikasi}>
      <p className="-mt-3 mb-5 text-center text-[13px]">Nomor: {s.nomor_surat}</p>
      <div className="text-[14px] leading-relaxed whitespace-pre-line">{s.isi_final}</div>
      <p className="mt-4 text-[14px]">Demikian surat ini dibuat untuk dipergunakan sebagaimana mestinya.</p>
    </DokumenResmi>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DokumenResmi, IdentitasMahasiswa } from "@/components/akademik/dokumen-resmi";
import { getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";
import { getMahasiswa } from "@/lib/data";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";
import { terbitkanKode } from "@/lib/verifikasi";

export const metadata: Metadata = { title: "Cetak KHS" };

export default async function CetakKhsPage({ searchParams }: PageProps<"/akademik/khs/cetak">) {
  const user = await requireIzin("nilai", "R");
  const { ta } = await searchParams;
  const [mhs, pengaturan, skala] = await Promise.all([getMahasiswa(user.userId), getPengaturan(), getSkalaNilai()]);
  if (!mhs) notFound();
  const riwayat = await getRiwayatNilai(mhs.id);
  const { perSemester, ipk, sksLulus } = hitungIndeks(riwayat, skala);
  const pilih = perSemester.find((s) => s.ta_kode === ta);
  if (!pilih) notFound();
  const nilai = riwayat.filter((n) => n.ta_kode === pilih.ta_kode && n.status === "dipublikasi");
  if (nilai.length === 0) notFound();
  const verifikasi = await terbitkanKode("Kartu Hasil Studi", `${mhs.nama} (${mhs.nim})`, {
    semester: `${pilih.semester_ke} · ${pilih.label}`,
    ips: pilih.ips?.toFixed(2) ?? "-",
    ipk: ipk?.toFixed(2) ?? "-",
  });

  return (
    <DokumenResmi pengaturan={pengaturan} judul="Kartu Hasil Studi" kembali={{ href: `/akademik/khs?ta=${pilih.ta_kode}`, label: "Kembali ke KHS" }} verifikasi={verifikasi}>
      <IdentitasMahasiswa
        baris={[
          ["Nama", mhs.nama],
          ["NIM", mhs.nim],
          ["Program Studi", `${mhs.jenjang} ${mhs.prodi}`],
          ["Semester", `${pilih.semester_ke} (${pilih.label})`],
          ["Dosen PA", mhs.dosen_pa ?? "-"],
          ["Fakultas", mhs.fakultas],
        ]}
      />
      <table className="mt-4 w-full border-collapse text-left">
        <thead>
          <tr className="border-y border-ink">
            <th className="py-1.5 pr-2">No</th>
            <th className="py-1.5 pr-2">Kode</th>
            <th className="py-1.5 pr-2">Mata Kuliah</th>
            <th className="py-1.5 pr-2 text-right">SKS</th>
            <th className="py-1.5 pr-2 text-center">Nilai</th>
            <th className="py-1.5 pr-2 text-right">Bobot</th>
            <th className="py-1.5 text-right">Mutu</th>
          </tr>
        </thead>
        <tbody>
          {nilai.map((n, i) => (
            <tr key={n.krs_detail_id} className="border-b border-line">
              <td className="py-1 pr-2">{i + 1}</td>
              <td className="py-1 pr-2">{n.kode_mk}</td>
              <td className="py-1 pr-2">{n.nama_mk}</td>
              <td className="py-1 pr-2 text-right">{n.sks}</td>
              <td className="py-1 pr-2 text-center font-semibold">{n.nilai_huruf}</td>
              <td className="py-1 pr-2 text-right">{Number(n.bobot).toFixed(2)}</td>
              <td className="py-1 text-right">{(Number(n.bobot) * n.sks).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-3 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 font-semibold">
        <dt>Indeks Prestasi Semester (IPS)</dt>
        <dd className="text-right">{pilih.ips?.toFixed(2) ?? "-"}</dd>
        <dt>Indeks Prestasi Kumulatif (IPK)</dt>
        <dd className="text-right">{ipk?.toFixed(2) ?? "-"}</dd>
        <dt>Total SKS Lulus</dt>
        <dd className="text-right">{sksLulus}</dd>
      </dl>
    </DokumenResmi>
  );
}

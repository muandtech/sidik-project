import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DokumenResmi, IdentitasMahasiswa } from "@/components/akademik/dokumen-resmi";
import { EmptyState, PageHeader } from "@/components/ui";
import { getRiwayatNilai, getSkalaNilai, hitungIndeks } from "@/lib/akademik";
import { getMahasiswa } from "@/lib/data";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";
import { terbitkanKode } from "@/lib/verifikasi";

export const metadata: Metadata = { title: "Transkrip Nilai" };

// FR-AK-13: transkrip nilai sementara dengan kode verifikasi. Mata kuliah yang diulang memakai nilai terbaik.
export default async function TranskripPage() {
  const user = await requireIzin("nilai", "R");
  const [mhs, pengaturan, skala] = await Promise.all([getMahasiswa(user.userId), getPengaturan(), getSkalaNilai()]);
  if (!mhs) notFound();
  const { terbaik, ipk, sksLulus } = hitungIndeks(await getRiwayatNilai(mhs.id), skala);
  const daftar = [...terbaik.values()].sort((a, b) => a.ta_kode.localeCompare(b.ta_kode) || a.kode_mk.localeCompare(b.kode_mk));
  if (daftar.length === 0) {
    return (
      <>
        <PageHeader boxed title="Transkrip Nilai" />
        <EmptyState>Belum ada nilai yang dipublikasikan.</EmptyState>
      </>
    );
  }
  const totalSks = daftar.reduce((n, d) => n + d.sks, 0);
  const totalMutu = daftar.reduce((n, d) => n + Number(d.bobot) * d.sks, 0);
  const verifikasi = await terbitkanKode("Transkrip Nilai Sementara", `${mhs.nama} (${mhs.nim})`, {
    prodi: `${mhs.jenjang} ${mhs.prodi}`,
    sks: sksLulus,
    ipk: ipk?.toFixed(2) ?? "-",
  });
  const semester = [...new Set(daftar.map((d) => d.semester_ke))].sort((a, b) => a - b);

  return (
    <DokumenResmi pengaturan={pengaturan} judul="Transkrip Nilai Sementara" kembali={{ href: "/akademik/khs", label: "Kembali ke KHS" }} verifikasi={verifikasi}>
      <IdentitasMahasiswa
        baris={[
          ["Nama", mhs.nama],
          ["NIM", mhs.nim],
          ["Program Studi", `${mhs.jenjang} ${mhs.prodi}`],
          ["Fakultas", mhs.fakultas],
          ["Angkatan", String(mhs.angkatan)],
          ["Tempat, Tgl Lahir", `${mhs.tempat_lahir ?? "-"}${mhs.tanggal_lahir ? `, ${mhs.tanggal_lahir}` : ""}`],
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
            <th className="py-1.5 text-right">Mutu</th>
          </tr>
        </thead>
        {semester.map((smt) => (
          <tbody key={smt}>
            <tr>
              <td colSpan={6} className="pt-2 pb-1 font-semibold">Semester {smt}</td>
            </tr>
            {daftar
              .filter((d) => d.semester_ke === smt)
              .map((d) => (
                <tr key={d.kode_mk} className="border-b border-line">
                  <td className="py-1 pr-2">{daftar.indexOf(d) + 1}</td>
                  <td className="py-1 pr-2">{d.kode_mk}</td>
                  <td className="py-1 pr-2">{d.nama_mk}</td>
                  <td className="py-1 pr-2 text-right">{d.sks}</td>
                  <td className="py-1 pr-2 text-center font-semibold">{d.nilai_huruf}</td>
                  <td className="py-1 text-right">{(Number(d.bobot) * d.sks).toFixed(2)}</td>
                </tr>
              ))}
          </tbody>
        ))}
      </table>
      <dl className="mt-3 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 font-semibold">
        <dt>Jumlah SKS ditempuh</dt>
        <dd className="text-right">{totalSks}</dd>
        <dt>Jumlah SKS lulus</dt>
        <dd className="text-right">{sksLulus}</dd>
        <dt>Jumlah mutu</dt>
        <dd className="text-right">{totalMutu.toFixed(2)}</dd>
        <dt>Indeks Prestasi Kumulatif</dt>
        <dd className="text-right">{ipk?.toFixed(2) ?? "-"}</dd>
      </dl>
      <p className="mt-2 text-[11px] text-gray-600">Transkrip sementara ini bukan pengganti transkrip akademik resmi kelulusan.</p>
    </DokumenResmi>
  );
}

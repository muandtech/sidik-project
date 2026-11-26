import type { Metadata } from "next";
import { DokumenResmi, IdentitasMahasiswa } from "@/components/akademik/dokumen-resmi";
import { EmptyState, PageHeader } from "@/components/ui";
import { getJadwalMahasiswa, getTahunAktif, labelTA } from "@/lib/akademik";
import { getMahasiswa } from "@/lib/data";
import { getKrs } from "@/lib/krs";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";
import { terbitkanKode } from "@/lib/verifikasi";

export const metadata: Metadata = { title: "Kartu Ujian" };

// FR-AK-10 / SD-S4-15: kartu ujian dari KRS disetujui, dengan kop institusi dan QR verifikasi.
export default async function KartuUjianPage({ searchParams }: PageProps<"/akademik/kartu-ujian">) {
  const user = await requireIzin("krs", "R");
  const ujian = (await searchParams).ujian === "uts" ? "UTS" : "UAS";
  const [mhs, ta, pengaturan] = await Promise.all([getMahasiswa(user.userId), getTahunAktif(), getPengaturan()]);
  const krs = mhs && ta ? await getKrs(mhs.id, ta.id) : null;
  if (!mhs || !ta || krs?.status !== "disetujui") {
    return (
      <>
        <PageHeader boxed title="Kartu Ujian" />
        <EmptyState>Kartu ujian tersedia setelah KRS semester aktif disetujui Dosen PA.</EmptyState>
      </>
    );
  }
  const jadwal = await getJadwalMahasiswa(mhs.id, ta.id);
  const kelas = [...new Map(jadwal.map((j) => [j.kelas_id, j])).values()];
  const verifikasi = await terbitkanKode(`Kartu Ujian ${ujian}`, `${mhs.nama} (${mhs.nim})`, { semester: labelTA(ta), sks: kelas.reduce((n, k) => n + k.sks, 0) });
  return (
    <DokumenResmi pengaturan={pengaturan} judul={`Kartu Ujian ${ujian === "UTS" ? "Tengah" : "Akhir"} Semester`} kembali={{ href: "/akademik/krs", label: "Kembali ke KRS" }} verifikasi={verifikasi}>
      <p className="-mt-3 mb-4 text-center text-[13px] print:hidden">
        <a href="?ujian=uts" className={ujian === "UTS" ? "font-bold" : "text-brand underline"}>UTS</a> · <a href="?ujian=uas" className={ujian === "UAS" ? "font-bold" : "text-brand underline"}>UAS</a>
      </p>
      <IdentitasMahasiswa baris={[["Nama", mhs.nama], ["NIM", mhs.nim], ["Program Studi", `${mhs.jenjang} ${mhs.prodi}`], ["Semester", `${krs.semester_ke} (${labelTA(ta)})`]]} />
      <table className="mt-4 w-full border-collapse text-left">
        <thead><tr className="border-y border-ink"><th className="py-1.5 pr-2">No</th><th className="py-1.5 pr-2">Kode</th><th className="py-1.5 pr-2">Mata Kuliah</th><th className="py-1.5 pr-2 text-right">SKS</th><th className="py-1.5 pr-2">Kelas</th><th className="w-32 py-1.5">Paraf Pengawas</th></tr></thead>
        <tbody>
          {kelas.map((k, i) => (
            <tr key={k.kelas_id} className="border-b border-line"><td className="py-2 pr-2">{i + 1}</td><td className="py-2 pr-2">{k.kode_mk}</td><td className="py-2 pr-2">{k.nama_mk}</td><td className="py-2 pr-2 text-right">{k.sks}</td><td className="py-2 pr-2">{k.kelas}</td><td className="py-2" /></tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[11px] text-gray-600">Kartu wajib dibawa bersama KTM selama ujian.</p>
    </DokumenResmi>
  );
}

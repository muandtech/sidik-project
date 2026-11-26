import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DokumenResmi, IdentitasMahasiswa } from "@/components/akademik/dokumen-resmi";
import { NAMA_HARI, getJadwalMahasiswa, getTahunAktif, labelTA } from "@/lib/akademik";
import { getMahasiswa } from "@/lib/data";
import { formatJam } from "@/lib/format";
import { getKrs, getPerubahanTerakhir } from "@/lib/krs";
import { getPengaturan } from "@/lib/konfigurasi";
import { requireIzin } from "@/lib/rbac";
import { terbitkanKode } from "@/lib/verifikasi";

export const metadata: Metadata = { title: "Cetak KRS" };

// FR-AK-10: cetak KRS (PDF lewat dialog cetak browser).
export default async function CetakKrsPage() {
  const user = await requireIzin("krs", "R");
  const [mhs, ta, pengaturan] = await Promise.all([getMahasiswa(user.userId), getTahunAktif(), getPengaturan()]);
  if (!mhs || !ta) notFound();
  const krs = await getKrs(mhs.id, ta.id);
  if (!krs || krs.status !== "disetujui") notFound();
  const perubahan = await getPerubahanTerakhir(krs.id);
  const jadwal = await getJadwalMahasiswa(mhs.id, ta.id);
  const kelas = [...new Map(jadwal.map((j) => [j.kelas_id, j])).values()];
  const total = kelas.reduce((n, k) => n + k.sks, 0);
  const verifikasi = await terbitkanKode("Kartu Rencana Studi", `${mhs.nama} (${mhs.nim})`, {
    semester: `${krs.semester_ke} · ${labelTA(ta)}`,
    sks: total,
    status: "Disetujui Dosen PA",
  });

  return (
    <DokumenResmi pengaturan={pengaturan} judul="Kartu Rencana Studi" kembali={{ href: "/akademik/krs", label: "Kembali ke KRS" }} verifikasi={verifikasi}>
      <IdentitasMahasiswa
        baris={[
          ["Nama", mhs.nama],
          ["NIM", mhs.nim],
          ["Program Studi", `${mhs.jenjang} ${mhs.prodi}`],
          ["Semester", `${krs.semester_ke} (${labelTA(ta)})`],
          ["Dosen PA", mhs.dosen_pa ?? "-"],
          ["Batas SKS", `${krs.maks_sks} SKS`],
        ]}
      />
      <table className="mt-4 w-full border-collapse text-left">
        <thead>
          <tr className="border-y border-ink">
            <th className="py-1.5 pr-2">No</th>
            <th className="py-1.5 pr-2">Kode</th>
            <th className="py-1.5 pr-2">Mata Kuliah</th>
            <th className="py-1.5 pr-2 text-right">SKS</th>
            <th className="py-1.5 pr-2">Kelas</th>
            <th className="py-1.5 pr-2">Jadwal</th>
            <th className="py-1.5">Dosen</th>
          </tr>
        </thead>
        <tbody>
          {kelas.map((k, i) => (
            <tr key={k.kelas_id} className="border-b border-line align-top">
              <td className="py-1 pr-2">{i + 1}</td>
              <td className="py-1 pr-2">{k.kode_mk}</td>
              <td className="py-1 pr-2">{k.nama_mk}</td>
              <td className="py-1 pr-2 text-right">{k.sks}</td>
              <td className="py-1 pr-2">{k.kelas}</td>
              <td className="py-1 pr-2">
                {jadwal.filter((j) => j.kelas_id === k.kelas_id).map((j) => (
                  <span key={j.jadwal_id} className="block">{NAMA_HARI[j.hari]} {formatJam(j.jam_mulai)}–{formatJam(j.jam_selesai)}</span>
                ))}
              </td>
              <td className="py-1">{k.dosen ?? "-"}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={3} className="py-1.5">Jumlah SKS</td>
            <td className="py-1.5 pr-2 text-right">{total}</td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>
      <p className="mt-3 text-[11px] text-gray-600">
        Disetujui Dosen PA ({krs.diproses_oleh_nama ?? mhs.dosen_pa ?? "-"}) pada {krs.diproses_at?.slice(0, 16) ?? "-"}.
        {perubahan?.status === "disetujui" &&
          ` Perubahan (tambah/batal) disetujui Kaprodi (${perubahan.diproses_oleh_nama ?? "-"}) pada ${perubahan.diproses_at?.slice(0, 16) ?? "-"}.`}
      </p>
    </DokumenResmi>
  );
}

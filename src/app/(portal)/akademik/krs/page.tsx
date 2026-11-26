import type { Metadata } from "next";
import { Lock, Printer } from "lucide-react";
import { KrsPicker } from "@/components/akademik/krs-picker";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { PERIODE, dalamPeriode, getTahunAktif, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggal, formatTanggalPanjang } from "@/lib/format";
import { cekKelayakan, getKrs, getMhsKrs, getPenawaran, getPerubahanTerakhir, hitungMaksSks } from "@/lib/krs";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Isi KRS" };

const LABEL_STATUS = {
  draf: { label: "Draf", kelas: "bg-gray-100 text-gray-600" },
  diajukan: { label: "Menunggu Persetujuan PA", kelas: "bg-amber-50 text-amber-700" },
  disetujui: { label: "Disetujui", kelas: "bg-green-50 text-success" },
  ditolak: { label: "Ditolak — perbaiki & ajukan ulang", kelas: "bg-red-50 text-danger" },
} as const;

// UC-SD-11: mahasiswa mengisi KRS (disetujui Dosen PA); tambah/batal disetujui Kaprodi.
export default async function KrsPage() {
  const user = await requireIzin("krs", "R");
  const ta = await getTahunAktif();
  const mhs = user.mahasiswaId ? await getMhsKrs(user.mahasiswaId) : null;
  if (!ta || !mhs) {
    return (
      <>
        <PageHeader boxed title="Kartu Rencana Studi" />
        <EmptyState>Belum ada semester aktif.</EmptyState>
      </>
    );
  }
  const krs = await getKrs(mhs.id, ta.id);
  const [penawaran, maks, terpilih, pa] = await Promise.all([
    getPenawaran(mhs, ta),
    hitungMaksSks(mhs, ta, krs?.semester_ke ?? mhs.semester),
    krs ? query<{ kelas_id: number }>("SELECT kelas_id FROM krs_detail WHERE krs_id = ?", [krs.id]) : Promise.resolve([]),
    query<{ nama: string }>("SELECT d.nama FROM dosen d WHERE d.id = ?", [mhs.dosen_pa_id ?? 0]),
  ]);
  const perubahan = krs?.status === "disetujui" ? await getPerubahanTerakhir(krs.id) : null;
  const usulan =
    perubahan?.status === "diajukan"
      ? (await query<{ kelas_id: number }>("SELECT kelas_id FROM krs_perubahan_detail WHERE perubahan_id = ?", [perubahan.id])).map((u) => u.kelas_id)
      : null;
  const layak = cekKelayakan(mhs, ta, krs, perubahan);
  const terpilihIds = terpilih.map((t) => t.kelas_id);
  const kursiSaya = krs && (krs.status === "diajukan" || krs.status === "disetujui") ? [...terpilihIds, ...(usulan ?? [])] : [];
  const periode = krs?.status === "disetujui" ? "perubahan" : "krs";

  return (
    <>
      <PageHeader
        boxed
        title="Kartu Rencana Studi"
        description={`${labelTA(ta)} · Semester ${krs?.semester_ke ?? mhs.semester} · Dosen PA: ${pa[0]?.nama ?? "belum ditetapkan"}`}
        actions={
          krs?.status === "disetujui" && (
            <>
              <ButtonLink href="/akademik/krs/cetak" variant="outline">
                <Printer className="size-4" aria-hidden /> Cetak KRS
              </ButtonLink>
              <ButtonLink href="/akademik/kartu-ujian" variant="plain">Kartu Ujian</ButtonLink>
            </>
          )
        }
      />

      <section className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-white px-4 py-3.5">
          <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">Status KRS</p>
          <p className="mt-1.5">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${LABEL_STATUS[krs?.status ?? "draf"].kelas}`}>
              {krs ? LABEL_STATUS[krs.status].label : "Belum diisi"}
            </span>
          </p>
          {krs?.diproses_at && (
            <p className="mt-1 text-xs text-muted">
              {krs.diproses_oleh_nama} · {formatTanggal(krs.diproses_at, true)}
            </p>
          )}
        </div>
        <div className="rounded-xl border border-line bg-white px-4 py-3.5">
          <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">Batas SKS</p>
          <p className="mt-1 text-xl font-bold">{maks.maks} SKS</p>
          <p className="text-xs text-muted">
            {maks.ips === null ? "Paket semester awal" : `IPS semester lalu ${maks.ips.toFixed(2)}`}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-white px-4 py-3.5">
          <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">Periode {PERIODE[periode].label}</p>
          <p className="mt-1 text-sm font-semibold">
            {ta[PERIODE[periode].mulai] ? `${formatTanggalPanjang(ta[PERIODE[periode].mulai])} – ${formatTanggalPanjang(ta[PERIODE[periode].selesai])}` : "Belum dijadwalkan"}
          </p>
          <p className={`text-xs font-semibold ${dalamPeriode(ta, periode) ? "text-success" : "text-muted"}`}>{dalamPeriode(ta, periode) ? "Sedang dibuka" : "Tutup"}</p>
        </div>
      </section>

      {krs?.catatan_pa && (
        <p className={`mb-5 rounded-xl px-4 py-3 text-sm ${krs.status === "ditolak" ? "bg-red-50 text-danger" : "bg-brand-soft"}`}>
          <span className="font-semibold">Catatan Dosen PA:</span> {krs.catatan_pa}
        </p>
      )}

      {perubahan && perubahan.status !== "ditarik" && (
        <p
          className={`mb-5 rounded-xl px-4 py-3 text-sm ${perubahan.status === "ditolak" ? "bg-red-50 text-danger" : perubahan.status === "diajukan" ? "bg-amber-50 text-amber-800" : "bg-green-50 text-success"}`}
        >
          <span className="font-semibold">
            {perubahan.status === "diajukan"
              ? "Perubahan KRS menunggu persetujuan Kaprodi."
              : perubahan.status === "disetujui"
                ? "Perubahan KRS disetujui Kaprodi."
                : "Perubahan KRS ditolak Kaprodi; KRS sebelumnya tetap berlaku."}
          </span>{" "}
          {perubahan.status === "diajukan"
            ? "Pilihan di bawah adalah usulan Anda; KRS yang disetujui masih berlaku."
            : perubahan.catatan && `Catatan: ${perubahan.catatan}`}
        </p>
      )}

      {!layak.boleh && (
        <div role="note" className="mb-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <ul className="space-y-1">
            {layak.alasan.map((a) => (
              <li key={a}>
                {a}
                {a.includes("tagihan") && (
                  <a href="/keuangan" className="ml-1 font-semibold underline">
                    Lihat tagihan
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {penawaran.length === 0 ? (
        <Card className="p-5">
          <EmptyState>Belum ada kelas yang ditawarkan untuk kurikulum Anda pada semester ini.</EmptyState>
        </Card>
      ) : (
        <KrsPicker
          penawaran={penawaran}
          terpilihAwal={usulan ?? terpilihIds}
          kursiSaya={kursiSaya}
          maksSks={maks.maks}
          bisaUbah={layak.boleh}
          hanyaAjukan={krs?.status === "disetujui"}
          status={krs?.status ?? null}
          menungguPerubahan={Boolean(usulan)}
        />
      )}
    </>
  );
}

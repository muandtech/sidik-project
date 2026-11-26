import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { koreksiNilai, publikasiNilai, validasiNilai } from "@/app/actions/nilai";
import { NilaiForm } from "@/components/akademik/nilai-form";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { dalamPeriode, getSkalaNilai, getTahunAktif, labelTA } from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Nilai Kelas" };

const LABEL = { draf: "Draf", diajukan: "Diajukan", divalidasi: "Divalidasi", dipublikasi: "Dipublikasi" } as const;

export default async function NilaiKelasPage({ params }: PageProps<"/staf/nilai/[kelasId]">) {
  const user = await requireIzin("nilai", "R");
  const id = Number((await params).kelasId);
  const kelas = Number.isInteger(id)
    ? await queryOne<{ id: number; kode: string; mk: string; sks: number; kelas: string; dosen_id: number | null; dosen: string | null; kaprodi_id: number | null; prodi: string; tahun_akademik_id: number }>(
        `SELECT kl.id, mk.kode, mk.nama AS mk, mk.sks, kl.nama AS kelas, kl.dosen_id, d.nama AS dosen, p.kaprodi_id, p.nama AS prodi, kl.tahun_akademik_id
           FROM kelas kl JOIN mata_kuliah mk ON mk.id = kl.mk_id JOIN kurikulum ku ON ku.id = mk.kurikulum_id
           JOIN prodi p ON p.id = ku.prodi_id LEFT JOIN dosen d ON d.id = kl.dosen_id WHERE kl.id = ?`,
        [id],
      )
    : null;
  if (!kelas) notFound();

  const pengampu = kelas.dosen_id !== null && kelas.dosen_id === user.dosenId;
  const kaprodi = user.role === "kaprodi" && kelas.kaprodi_id === user.dosenId;
  const baak = user.role === "baak";
  // Dosen lain hanya boleh melihat kelas yang diampunya ("R kelas ampu").
  if (!pengampu && !kaprodi && !baak && user.role !== "pimpinan" && user.role !== "superadmin") notFound();

  const [peserta, skala, ta] = await Promise.all([
    query<{ krs_detail_id: number; nim: string; nama: string; nilai_angka: string | null; nilai_huruf: string | null; status: keyof typeof LABEL | null; sumber: string | null }>(
      `SELECT kd.id AS krs_detail_id, m.nim, m.nama, n.nilai_angka, n.nilai_huruf, n.status, n.sumber
         FROM krs_detail kd JOIN krs k ON k.id = kd.krs_id JOIN mahasiswa m ON m.id = k.mahasiswa_id
         LEFT JOIN nilai n ON n.krs_detail_id = kd.id
        WHERE kd.kelas_id = ? AND k.status = 'disetujui' ORDER BY m.nim`,
      [kelas.id],
    ),
    getSkalaNilai(),
    getTahunAktif(),
  ]);
  const semua = (s: string) => peserta.length > 0 && peserta.every((p) => p.status === s);
  const terkunci = peserta.some((p) => p.status === "divalidasi" || p.status === "dipublikasi") || semua("diajukan");
  const periodeBuka = kelas.tahun_akademik_id === ta?.id && dalamPeriode(ta, "nilai");
  const bisaInput = (pengampu && periodeBuka) || baak;

  return (
    <>
      <div className="mb-4">
        <ButtonLink href="/staf/nilai" variant="plain">
          <ArrowLeft className="size-4" aria-hidden /> Kembali
        </ButtonLink>
      </div>
      <PageHeader
        boxed
        title={`${kelas.mk} — Kelas ${kelas.kelas}`}
        description={`${kelas.kode} · ${kelas.sks} SKS · ${kelas.prodi} · Dosen: ${kelas.dosen ?? "-"}${ta ? ` · ${labelTA(ta)}` : ""}`}
      />

      {peserta.length === 0 ? (
        <EmptyState>Belum ada mahasiswa dengan KRS disetujui di kelas ini.</EmptyState>
      ) : bisaInput && !terkunci ? (
        <Card className="mb-5">
          <CardHeader title="Input Nilai Akhir" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <p className="mb-3 text-xs text-muted">
              Nilai akhir biasanya dikirim otomatis dari E-Learning. Form ini adalah jalur cadangan input manual (FR-AK-20).
              Skala: {skala.map((s) => `${s.huruf} ≥ ${Number(s.min_angka)}`).join(" · ")}
            </p>
            <NilaiForm kelasId={kelas.id} peserta={peserta} skala={skala} terkunci={false} />
          </div>
        </Card>
      ) : (
        <Card className="mb-5">
          <CardHeader title="Daftar Nilai" action={!periodeBuka && pengampu ? <span className="text-xs text-muted">Di luar periode input nilai</span> : undefined} />
          <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="bg-canvas text-[13px] font-semibold">
                  <th scope="col" className="px-3 py-2.5">Mahasiswa</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Angka</th>
                  <th scope="col" className="px-3 py-2.5 text-center">Huruf</th>
                  <th scope="col" className="px-3 py-2.5">Status</th>
                  {baak && <th scope="col" className="px-3 py-2.5">Koreksi (BAAK)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {peserta.map((p) => (
                  <tr key={p.krs_detail_id} className="align-top">
                    <td className="px-3 py-2.5">
                      <span className="font-medium">{p.nama}</span>
                      <span className="block text-xs text-muted">{p.nim}{p.sumber ? ` · sumber ${p.sumber}` : ""}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right">{p.nilai_angka !== null ? Number(p.nilai_angka) : "-"}</td>
                    <td className="px-3 py-2.5 text-center font-bold">{p.nilai_huruf ?? "-"}</td>
                    <td className="px-3 py-2.5 text-xs">{p.status ? LABEL[p.status] : "Belum diisi"}</td>
                    {baak && (
                      <td className="px-3 py-2.5">
                        {p.status === "dipublikasi" && (
                          <details>
                            <summary className="cursor-pointer text-xs font-semibold text-danger">Koreksi</summary>
                            <AksiForm action={koreksiNilai} tombol="Simpan Koreksi" varian="bahaya" className="mt-2">
                              <input type="hidden" name="krs_detail_id" value={p.krs_detail_id} />
                              <div className="grid grid-cols-[90px_1fr] gap-2">
                                <input aria-label="Nilai baru" name="nilai_angka" inputMode="decimal" required defaultValue={Number(p.nilai_angka)} className={inputClass} />
                                <input aria-label="Alasan koreksi" name="alasan" required minLength={5} placeholder="Alasan koreksi" className={inputClass} />
                              </div>
                            </AksiForm>
                          </details>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(kaprodi || baak) && semua("diajukan") && (
        <Card className="mb-5">
          <CardHeader title="Validasi Nilai" />
          <div className="grid gap-5 p-4 pt-2 sm:p-5 sm:pt-2 lg:grid-cols-2">
            <AksiForm action={validasiNilai} tombol="Validasi Nilai">
              <input type="hidden" name="kelas_id" value={kelas.id} />
              <input type="hidden" name="keputusan" value="validasi" />
              <p className="text-xs text-muted">Nilai yang divalidasi terkunci untuk dosen dan siap dipublikasi BAAK.</p>
            </AksiForm>
            <AksiForm action={validasiNilai} tombol="Kembalikan untuk Revisi" varian="bahaya">
              <input type="hidden" name="kelas_id" value={kelas.id} />
              <input type="hidden" name="keputusan" value="kembalikan" />
              <Field label="Catatan revisi untuk dosen" htmlFor="cat-revisi">
                <input id="cat-revisi" name="catatan" required minLength={5} maxLength={200} className={inputClass} />
              </Field>
            </AksiForm>
          </div>
        </Card>
      )}

      {baak && semua("divalidasi") && (
        <Card>
          <CardHeader title="Publikasi" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <AksiForm action={publikasiNilai} tombol="Publikasikan Nilai" konfirmasi="Publikasikan nilai kelas ini? Nilai akan terkunci dan tampil di KHS mahasiswa.">
              <input type="hidden" name="kelas_id" value={kelas.id} />
              <p className="text-xs text-muted">Setelah dipublikasi, IPS/IPK dihitung ulang dan koreksi hanya dapat dilakukan BAAK dengan alasan.</p>
            </AksiForm>
          </div>
        </Card>
      )}
    </>
  );
}

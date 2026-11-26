import type { Metadata } from "next";
import { kirimNilai, perbaruiStatusNilai, simpanBobot, simpanNilaiManual } from "@/app/actions/nilai";
import { AksiForm, Field, inputClass } from "@/components/form";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { aksesKelas } from "@/lib/akses";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { KOMPONEN, LABEL_KOMPONEN, rekapKelas } from "@/lib/nilai";
import { requireUser } from "@/lib/session";
import { syncStatusNilai } from "@/lib/sync";

export const metadata: Metadata = { title: "Nilai" };

const STATUS_SIDIK: Record<string, string> = { belum_ada: "Belum dikirim", draf: "Draf", diajukan: "Menunggu validasi", divalidasi: "Divalidasi", dipublikasi: "Dipublikasi" };

// FR-EL-11/12/20: rekap berbobot, kirim ke SIDIK, status validasi, kunci setelah publikasi.
export default async function NilaiPage({ params, searchParams }: PageProps<"/kelas/[id]/nilai">) {
  const user = await requireUser();
  const { course, peran } = await aksesKelas(user, Number((await params).id));
  const { baris, bobot } = await rekapKelas(course.id);
  const status = await syncStatusNilai(course.id).catch(() => []);
  const statusNim = new Map(status.map((s) => [s.nim, s]));
  const totalBobot = KOMPONEN.reduce((n, k) => n + bobot[k], 0);
  const fmt = (n: number | null) => (n === null ? "–" : n.toFixed(1));

  if (peran === "mahasiswa") {
    const b = baris.find((x) => x.sidik_user_id === user.sidikUserId);
    const st = b ? statusNim.get(b.nim) : undefined;
    return (
      <Card>
        <CardHeader title="Nilai Pembelajaran Saya" />
        {!b ? <div className="p-5"><EmptyState>Belum ada data nilai.</EmptyState></div> : (
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <ul className="divide-y divide-line text-sm">
              {KOMPONEN.map((k) => <li key={k} className="flex justify-between py-2"><span>{LABEL_KOMPONEN[k]} <span className="text-xs text-muted">({bobot[k]}%)</span></span><span className="font-semibold">{fmt(b.komponen[k])}</span></li>)}
              <li className="flex justify-between py-2 font-bold"><span>Nilai akhir (perkiraan)</span><span>{b.akhir.toFixed(2)}</span></li>
            </ul>
            <p className="mt-3 text-xs text-muted">
              Status di SIDIK: {st ? STATUS_SIDIK[st.status] ?? st.status : "Belum dikirim"}{st?.nilai_huruf && st.status === "dipublikasi" ? ` · Nilai resmi ${st.nilai_huruf}` : ""}. Nilai resmi hanya yang tampil di KHS SIDIK.
            </p>
          </div>
        )}
      </Card>
    );
  }

  const [riwayat, sp] = await Promise.all([
    query<{ status: string; jumlah: number; created_at: string; respons: string | null }>("SELECT status, jumlah, created_at, respons FROM grade_submission WHERE course_id = ? ORDER BY id DESC LIMIT 5", [course.id]),
    searchParams,
  ]);
  const manual = typeof sp.manual === "string" && (KOMPONEN as readonly string[]).includes(sp.manual) ? (sp.manual as (typeof KOMPONEN)[number]) : null;
  const dosen = peran === "dosen" && !course.nilai_terkunci;

  return (
    <>
      {course.nilai_terkunci ? (
        <p className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-sm font-semibold text-success">Nilai kelas sudah dipublikasikan SIDIK dan terkunci di E-Learning (FR-EL-20).</p>
      ) : null}
      {dosen && (
        <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_360px]">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-2 font-bold">Bobot Komponen (total {totalBobot}%)</h2>
            <AksiForm action={simpanBobot} tombol="Simpan Bobot">
              <input type="hidden" name="course_id" value={course.id} />
              <div className="grid grid-cols-5 gap-2">
                {KOMPONEN.map((k) => (
                  <Field key={k} label={`${LABEL_KOMPONEN[k]} %`} htmlFor={`b-${k}`}><input id={`b-${k}`} name={k} type="number" min={0} max={100} defaultValue={bobot[k]} className={inputClass} /></Field>
                ))}
              </div>
            </AksiForm>
          </Card>
          <Card className="p-4 sm:p-5">
            <h2 className="mb-2 font-bold">Kirim ke SIDIK</h2>
            <p className="mb-3 text-xs text-muted">Nilai akhir peserta aktif dikirim dalam satu batch; dapat dikirim ulang selama belum divalidasi.</p>
            <div className="flex flex-wrap gap-2">
              <AksiForm action={kirimNilai} tombol="Kirim Nilai ke SIDIK" konfirmasi="Kirim nilai akhir seluruh peserta ke SIDIK?"><input type="hidden" name="course_id" value={course.id} /></AksiForm>
              <AksiForm action={perbaruiStatusNilai} tombol="Cek Status" varian="biasa"><input type="hidden" name="course_id" value={course.id} /></AksiForm>
            </div>
            {riwayat.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs">
                {riwayat.map((r, i) => <li key={i} className={r.status === "diterima" ? "text-success" : "text-danger"}>{formatTanggal(r.created_at, true)} · {r.status} · {r.jumlah} nilai</li>)}
              </ul>
            )}
          </Card>
        </div>
      )}
      <Card>
        <CardHeader
          title="Rekap Nilai"
          action={dosen ? (
            <span className="flex flex-wrap gap-2 text-xs">
              Input manual:{KOMPONEN.map((k) => <a key={k} href={`?manual=${k}`} className={`font-semibold ${manual === k ? "text-ink underline" : "text-campus"}`}>{LABEL_KOMPONEN[k]}</a>)}
            </span>
          ) : undefined}
        />
        <div className="overflow-x-auto p-4 pt-2 sm:p-5 sm:pt-2">
          {baris.length === 0 ? <EmptyState>Belum ada peserta.</EmptyState> : (
            <AksiForm action={simpanNilaiManual} tombol={manual ? `Simpan Nilai ${LABEL_KOMPONEN[manual]}` : ""} className={manual ? "" : "[&>div:last-child]:hidden"}>
              <input type="hidden" name="course_id" value={course.id} />
              {manual && <input type="hidden" name="komponen" value={manual} />}
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    <th scope="col" className="px-3 py-2">Mahasiswa</th>
                    {KOMPONEN.map((k) => <th key={k} scope="col" className="px-3 py-2 text-right">{LABEL_KOMPONEN[k]} <span className="font-normal text-muted">{bobot[k]}%</span></th>)}
                    <th scope="col" className="px-3 py-2 text-right">Akhir</th>
                    <th scope="col" className="px-3 py-2">SIDIK</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {baris.map((b) => {
                    const st = statusNim.get(b.nim);
                    return (
                      <tr key={b.sidik_user_id} className={b.status === "nonaktif" ? "text-muted" : ""}>
                        <td className="px-3 py-2">{b.nama} <span className="text-xs text-muted">{b.nim}{b.status === "nonaktif" && " · batal KRS"}</span></td>
                        {KOMPONEN.map((k) => (
                          <td key={k} className="px-3 py-2 text-right">
                            {manual === k ? (
                              <input aria-label={`${LABEL_KOMPONEN[k]} ${b.nama}`} name={`n_${b.sidik_user_id}`} inputMode="decimal" defaultValue={b.manual[k] ? String(b.komponen[k]) : ""} placeholder={fmt(b.komponen[k])} className={`${inputClass} w-20 text-right`} />
                            ) : (
                              <>{fmt(b.komponen[k])}{b.manual[k] && <span className="text-xs text-campus" title="Nilai manual"> *</span>}</>
                            )}
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right font-bold">{b.akhir.toFixed(2)}</td>
                        <td className="px-3 py-2 text-xs">{st ? `${STATUS_SIDIK[st.status] ?? st.status}${st.nilai_huruf ? ` (${st.nilai_huruf})` : ""}` : "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">Presensi: hadir ÷ pertemuan yang sudah dipresensi. * nilai input manual dosen. Kosongkan isian untuk kembali ke nilai otomatis.</p>
            </AksiForm>
          )}
        </div>
      </Card>
    </>
  );
}

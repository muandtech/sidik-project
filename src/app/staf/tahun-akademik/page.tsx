import type { Metadata } from "next";
import Link from "next/link";
import { aktifkanTahunAkademik, aturPeriodeKrs, hapusAgenda, simpanTahunAkademik, tambahAgenda } from "@/app/actions/akademik";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { PERIODE, dalamPeriode, getDaftarTahunAkademik, labelTA, type JenisPeriode } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatTanggalPanjang } from "@/lib/format";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Tahun & Kalender Akademik" };

const JENIS_AGENDA = { kegiatan: "Kegiatan", libur: "Libur", ujian: "Ujian", administrasi: "Administrasi" };

// SD-S2-07: hanya satu semester aktif; periode KRS, tambah/batal, perkuliahan, UTS, UAS, dan input nilai.
export default async function TahunAkademikPage({ searchParams }: PageProps<"/staf/tahun-akademik">) {
  const user = await requireIzin("master", "R");
  const params = await searchParams;
  const bolehU = await punyaIzin(user, "master", "U");
  const daftar = await getDaftarTahunAkademik();
  const editId = Number(params.edit) || 0;
  const edit = daftar.find((t) => t.id === editId) ?? null;
  const aktif = daftar.find((t) => t.aktif);
  const pilih = daftar.find((t) => t.id === Number(params.ta)) ?? daftar.find((t) => t.aktif) ?? daftar[0];
  const agenda = pilih
    ? await query<{ id: number; judul: string; mulai: string; selesai: string; jenis: keyof typeof JENIS_AGENDA }>(
        "SELECT id, judul, mulai, selesai, jenis FROM agenda_akademik WHERE tahun_akademik_id = ? ORDER BY mulai",
        [pilih.id],
      )
    : [];

  return (
    <>
      <PageHeader boxed title="Tahun & Kalender Akademik" description="Fitur KRS dan input nilai hanya terbuka di dalam periodenya masing-masing." />

      {bolehU && aktif && (
        <Card className="mb-5">
          <CardHeader title={`Buka / Tutup KRS — ${labelTA(aktif)}`} />
          <div className="grid gap-4 p-4 pt-2 sm:grid-cols-2 sm:p-5 sm:pt-2">
            {(["krs", "perubahan"] as const).map((j) => {
              const buka = dalamPeriode(aktif, j);
              const mulai = aktif[PERIODE[j].mulai];
              return (
                <div key={j} className="rounded-lg border border-line p-3">
                  <p className="text-sm font-semibold">
                    {PERIODE[j].label}{" "}
                    <span className={`text-[11px] font-bold uppercase ${buka ? "text-success" : "text-muted"}`}>{buka ? "Dibuka" : "Ditutup"}</span>
                  </p>
                  <p className="mt-0.5 mb-3 text-xs text-muted">
                    {mulai ? `${formatTanggalPanjang(mulai)} – ${formatTanggalPanjang(aktif[PERIODE[j].selesai])}` : "Belum dijadwalkan"}
                  </p>
                  {buka ? (
                    <AksiForm action={aturPeriodeKrs} tombol="Tutup Sekarang" varian="bahaya" konfirmasi={`Tutup ${PERIODE[j].label}?`}>
                      <input type="hidden" name="jenis" value={j} />
                      <input type="hidden" name="aksi" value="tutup" />
                    </AksiForm>
                  ) : (
                    <AksiForm action={aturPeriodeKrs} tombol="Buka Sekarang" konfirmasi={`Buka ${PERIODE[j].label} mulai hari ini?`}>
                      <input type="hidden" name="jenis" value={j} />
                      <input type="hidden" name="aksi" value="buka" />
                      <Field label="Dibuka sampai" htmlFor={`sampai-${j}`}>
                        <input id={`sampai-${j}`} type="date" name="sampai" required className={inputClass} />
                      </Field>
                    </AksiForm>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Card className="mb-5">
        <CardHeader title="Daftar Tahun Akademik" />
        <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
          {bolehU && (
            <details open={Boolean(edit)} id="form-ta" className="rounded-lg border border-line p-3 sm:p-4">
              <summary className="cursor-pointer text-sm font-semibold text-brand">
                {edit ? `Ubah ${labelTA(edit)}` : "+ Tambah Tahun Akademik"}
              </summary>
              <AksiForm action={simpanTahunAkademik} tombol={edit ? "Simpan Perubahan" : "Tambah"} className="mt-3" resetSukses={!edit}>
                {edit && <input type="hidden" name="id" value={edit.id} />}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Tahun (mis. 2027/2028)" htmlFor="ta-tahun">
                    <input id="ta-tahun" name="tahun" required pattern="\d{4}/\d{4}" defaultValue={edit?.tahun} className={inputClass} />
                  </Field>
                  <Field label="Periode" htmlFor="ta-periode">
                    <select id="ta-periode" name="periode" defaultValue={edit?.periode ?? "Ganjil"} className={inputClass}>
                      <option>Ganjil</option>
                      <option>Genap</option>
                    </select>
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(Object.keys(PERIODE) as JenisPeriode[]).map((j) => (
                    <fieldset key={j} className="rounded-md border border-line p-2.5">
                      <legend className="px-1 text-xs font-semibold">{PERIODE[j].label}</legend>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-[11px] text-muted">
                          Mulai
                          <input type="date" name={PERIODE[j].mulai} defaultValue={edit?.[PERIODE[j].mulai]?.slice(0, 10) ?? ""} className={inputClass} />
                        </label>
                        <label className="text-[11px] text-muted">
                          Selesai
                          <input type="date" name={PERIODE[j].selesai} defaultValue={edit?.[PERIODE[j].selesai]?.slice(0, 10) ?? ""} className={inputClass} />
                        </label>
                      </div>
                    </fieldset>
                  ))}
                </div>
              </AksiForm>
            </details>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="bg-canvas text-[13px] font-semibold">
                  <th scope="col" className="px-3 py-2.5">Semester</th>
                  <th scope="col" className="px-3 py-2.5">KRS</th>
                  <th scope="col" className="px-3 py-2.5">Tambah/Batal</th>
                  <th scope="col" className="px-3 py-2.5">Perkuliahan</th>
                  <th scope="col" className="px-3 py-2.5">Input Nilai</th>
                  <th scope="col" className="px-3 py-2.5">Status</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {daftar.map((t) => (
                  <tr key={t.id} className="align-top">
                    <td className="px-3 py-2.5 font-semibold">
                      <Link href={`?ta=${t.id}#kalender`} className="hover:text-brand hover:underline">
                        {labelTA(t)}
                      </Link>
                      <span className="block text-xs font-normal text-muted">{t.kode}</span>
                    </td>
                    {(["krs", "perubahan", "kuliah", "nilai"] as const).map((j) => (
                      <td key={j} className="px-3 py-2.5 text-xs">
                        {t[PERIODE[j].mulai] ? `${formatTanggalPanjang(t[PERIODE[j].mulai])} – ${formatTanggalPanjang(t[PERIODE[j].selesai])}` : "-"}
                        {t.aktif && dalamPeriode(t, j) ? <span className="block font-bold text-success uppercase">Dibuka</span> : null}
                      </td>
                    ))}
                    <td className="px-3 py-2.5">
                      {t.aktif ? <span className="text-[11px] font-bold text-success uppercase">Aktif</span> : <span className="text-xs text-muted">-</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      {bolehU && (
                        <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-1">
                          <Link href={`?edit=${t.id}#form-ta`} className="text-[13px] font-semibold text-brand hover:underline">
                            Ubah
                          </Link>
                          {!t.aktif && (
                            <AksiForm
                              action={aktifkanTahunAkademik}
                              tombol="Jadikan Aktif"
                              varian="biasa"
                              konfirmasi={`Jadikan ${labelTA(t)} semester aktif? Semester aktif sebelumnya akan dinonaktifkan.`}
                              className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs"
                            >
                              <input type="hidden" name="id" value={t.id} />
                            </AksiForm>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>

      {pilih && (
        <Card>
          <div id="kalender">
            <CardHeader title={`Kalender Akademik ${labelTA(pilih)}`} />
          </div>
          <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
            {bolehU && (
              <AksiForm action={tambahAgenda} tombol="Tambah Agenda" resetSukses>
                <input type="hidden" name="tahun_akademik_id" value={pilih.id} />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
                  <Field label="Kegiatan" htmlFor="ag-judul">
                    <input id="ag-judul" name="judul" required maxLength={120} className={inputClass} />
                  </Field>
                  <Field label="Mulai" htmlFor="ag-mulai">
                    <input id="ag-mulai" type="date" name="mulai" required className={inputClass} />
                  </Field>
                  <Field label="Selesai (opsional)" htmlFor="ag-selesai">
                    <input id="ag-selesai" type="date" name="selesai" className={inputClass} />
                  </Field>
                  <Field label="Jenis" htmlFor="ag-jenis">
                    <select id="ag-jenis" name="jenis" className={inputClass}>
                      {Object.entries(JENIS_AGENDA).map(([v, l]) => (
                        <option key={v} value={v}>{l}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </AksiForm>
            )}
            {agenda.length === 0 ? (
              <EmptyState>Belum ada agenda tambahan. Periode akademik di atas otomatis tampil di kalender mahasiswa.</EmptyState>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {agenda.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-semibold">{a.judul}</span>{" "}
                      <span className="text-muted">
                        · {formatTanggalPanjang(a.mulai)}
                        {a.selesai !== a.mulai && ` – ${formatTanggalPanjang(a.selesai)}`} · {JENIS_AGENDA[a.jenis]}
                      </span>
                    </span>
                    {bolehU && (
                      <AksiForm action={hapusAgenda} tombol="Hapus" varian="bahaya" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                        <input type="hidden" name="id" value={a.id} />
                      </AksiForm>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}
    </>
  );
}

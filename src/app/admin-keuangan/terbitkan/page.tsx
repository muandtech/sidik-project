import type { Metadata } from "next";
import Link from "next/link";
import { batalkanTerbit, buatDrafTagihan, hapusDraf, koreksiDraf, terbitkanDraf } from "@/app/actions/tarif";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getDaftarTahunAkademik, labelTA } from "@/lib/akademik";
import { query } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";
import { getJenisBiaya, hitungPratinjau } from "@/lib/tarif";

export const metadata: Metadata = { title: "Terbitkan Tagihan" };

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S4-02: generate massal → pratinjau → draf (dapat dikoreksi) → terbit; tagihan terbit hanya dibatalkan dengan alasan.
export default async function TerbitkanPage({ searchParams }: PageProps<"/admin-keuangan/terbitkan">) {
  await requireIzin("tagihan", "R");
  const params = await searchParams;
  const daftarTA = await getDaftarTahunAkademik();
  const ta = daftarTA.find((t) => String(t.id) === satu(params.ta)) ?? daftarTA.find((t) => t.aktif) ?? daftarTA[0];
  const biayaDipilih = (Array.isArray(params.biaya) ? params.biaya : params.biaya ? [params.biaya] : []).map(Number);
  const jatuhTempo = /^\d{4}-\d{2}-\d{2}$/.test(satu(params.jatuh_tempo)) ? satu(params.jatuh_tempo) : (ta?.krs_selesai?.slice(0, 10) ?? "");
  const [biaya, pratinjau, tagihan] = ta
    ? await Promise.all([
        getJenisBiaya(),
        "pratinjau" in params ? hitungPratinjau(ta, biayaDipilih) : Promise.resolve(null),
        query<{ id: number; no_tagihan: string; nim: string; nama: string; jumlah: string; jatuh_tempo: string; status_terbit: "draf" | "terbit" | "batal"; status: string; alasan_batal: string | null; komponen: string | null }>(
          `SELECT t.id, t.no_tagihan, m.nim, m.nama, t.jumlah, t.jatuh_tempo, t.status_terbit, t.status, t.alasan_batal,
                  (SELECT GROUP_CONCAT(CONCAT(k.id, '|', k.nama, '|', k.jumlah) SEPARATOR ';;') FROM tagihan_komponen k WHERE k.tagihan_id = t.id) AS komponen
             FROM tagihan t JOIN mahasiswa m ON m.id = t.mahasiswa_id
            WHERE t.tahun_akademik = ? AND t.periode = ?
            ORDER BY FIELD(t.status_terbit, 'draf', 'terbit', 'batal'), m.nim`,
          [ta.tahun, ta.periode],
        ),
      ])
    : [[], null, []];
  const draf = tagihan.filter((t) => t.status_terbit === "draf");
  const siap = pratinjau?.filter((p) => !p.sudahAda && !p.masalah) ?? [];

  return (
    <>
      <PageHeader boxed title="Terbitkan Tagihan Semester" description="Generate massal untuk mahasiswa aktif & cuti, periksa pratinjau dan draf, lalu terbitkan." />
      {!ta ? (
        <EmptyState>Belum ada tahun akademik.</EmptyState>
      ) : (
        <>
          <Card className="mb-5">
            <CardHeader title="1. Pratinjau" />
            <form method="get" className="grid gap-3 p-4 pt-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:p-5 sm:pt-2">
              <input type="hidden" name="pratinjau" value="1" />
              <Field label="Tahun akademik" htmlFor="g-ta">
                <select id="g-ta" name="ta" defaultValue={ta.id} className={inputClass}>
                  {daftarTA.map((t) => <option key={t.id} value={t.id}>{labelTA(t)}{t.aktif ? " (aktif)" : ""}</option>)}
                </select>
              </Field>
              <Field label="Jatuh tempo" htmlFor="g-jt">
                <input id="g-jt" name="jatuh_tempo" type="date" required defaultValue={jatuhTempo} className={inputClass} />
              </Field>
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted">Biaya tambahan</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {biaya.filter((b) => b.aktif).map((b) => (
                    <label key={b.id} className="flex items-center gap-1.5 text-sm">
                      <input type="checkbox" name="biaya" value={b.id} defaultChecked={biayaDipilih.includes(b.id)} className="size-4 accent-brand" />
                      {b.nama}{b.semester ? ` (smt ${b.semester})` : ""}
                    </label>
                  ))}
                  {biaya.every((b) => !b.aktif) && <span className="text-xs text-muted">Belum ada — atur di menu Tarif UKT.</span>}
                </div>
              </fieldset>
              <div className="flex items-end">
                <button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Hitung</button>
              </div>
            </form>
            {pratinjau && (
              <div className="border-t border-line p-4 sm:p-5">
                <p className="mb-3 text-sm">
                  <span className="font-semibold">{siap.length}</span> tagihan siap dibuat ({formatRupiah(siap.reduce((n, p) => n + p.total, 0))}) ·{" "}
                  {pratinjau.filter((p) => p.sudahAda).length} sudah punya tagihan ·{" "}
                  <span className="text-danger">{pratinjau.filter((p) => p.masalah && !p.sudahAda).length} bermasalah</span>
                </p>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="sticky top-0 bg-canvas">
                      <tr className="text-[13px] font-semibold">
                        <th scope="col" className="px-3 py-2">Mahasiswa</th>
                        <th scope="col" className="px-3 py-2">Status</th>
                        <th scope="col" className="px-3 py-2">Gol.</th>
                        <th scope="col" className="px-3 py-2">Komponen</th>
                        <th scope="col" className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {pratinjau.map((p) => (
                        <tr key={p.mahasiswa_id} className={p.sudahAda ? "text-muted" : p.masalah ? "bg-red-50/60" : ""}>
                          <td className="px-3 py-2"><span className="font-medium">{p.nama}</span> <span className="text-xs text-muted">{p.nim} · smt {p.semester}</span></td>
                          <td className="px-3 py-2 text-xs capitalize">{p.status_akademik}</td>
                          <td className="px-3 py-2">{p.golongan ?? "-"}</td>
                          <td className="px-3 py-2 text-xs">
                            {p.sudahAda ? "Sudah ada tagihan semester ini" : p.masalah ? <span className="text-danger">{p.masalah}</span> : p.komponen.map((k) => `${k.nama} ${formatRupiah(k.jumlah)}`).join(" + ")}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold">{p.sudahAda || p.masalah ? "-" : formatRupiah(p.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {siap.length > 0 && (
                  <AksiForm action={buatDrafTagihan} tombol={`2. Buat ${siap.length} Draf Tagihan`} className="mt-4">
                    <input type="hidden" name="tahun_akademik_id" value={ta.id} />
                    <input type="hidden" name="jatuh_tempo" value={jatuhTempo} />
                    {biayaDipilih.map((b) => <input key={b} type="hidden" name="jenis_biaya" value={b} />)}
                  </AksiForm>
                )}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader
              title={`Tagihan ${labelTA(ta)}`}
              action={
                draf.length > 0 ? (
                  <AksiForm id="terbit-massal" action={terbitkanDraf} tombol={`3. Terbitkan ${draf.length} Draf`} konfirmasi="Terbitkan draf? Mahasiswa akan menerima notifikasi tagihan.">
                    {draf.map((d) => <input key={d.id} type="hidden" name="id" value={d.id} />)}
                  </AksiForm>
                ) : undefined
              }
            />
            <div className="p-4 pt-2 sm:p-5 sm:pt-2">
              {tagihan.length === 0 ? (
                <EmptyState>Belum ada tagihan untuk semester ini.</EmptyState>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {tagihan.map((t) => {
                    const komponen = (t.komponen ?? "").split(";;").filter(Boolean).map((k) => k.split("|"));
                    return (
                      <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            {t.nama} <span className="text-xs font-normal text-muted">{t.nim} · {t.no_tagihan}</span>
                          </p>
                          <p className="text-xs text-muted">
                            {formatRupiah(t.jumlah)} · jatuh tempo {formatTanggal(t.jatuh_tempo)}
                            {t.status_terbit === "terbit" && ` · ${t.status.replace("_", " ")}`}
                            {t.alasan_batal && ` · ${t.alasan_batal}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-start gap-3">
                          <span className={`text-[11px] font-bold uppercase ${t.status_terbit === "terbit" ? "text-success" : t.status_terbit === "draf" ? "text-amber-700" : "text-danger"}`}>{t.status_terbit}</span>
                          {t.status_terbit === "terbit" && <Link href={`/admin-keuangan/tagihan/${t.id}`} className="text-[13px] font-semibold text-brand hover:underline">Kelola</Link>}
                          {t.status_terbit === "draf" && (
                            <details>
                              <summary className="cursor-pointer text-[13px] font-semibold text-brand">Koreksi</summary>
                              <AksiForm action={koreksiDraf} tombol="Simpan" className="mt-2">
                                <input type="hidden" name="id" value={t.id} />
                                {komponen.map(([id, nama, jumlah]) => (
                                  <label key={id} className="block text-xs text-muted">
                                    {nama}
                                    <input name={`komponen_${id}`} inputMode="numeric" defaultValue={Number(jumlah)} className={inputClass} />
                                  </label>
                                ))}
                              </AksiForm>
                              <AksiForm action={hapusDraf} tombol="Hapus Draf" varian="bahaya" className="mt-2 [&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                                <input type="hidden" name="id" value={t.id} />
                              </AksiForm>
                            </details>
                          )}
                          {t.status_terbit === "terbit" && t.status === "belum_lunas" && (
                            <details>
                              <summary className="cursor-pointer text-[13px] font-semibold text-danger">Batalkan</summary>
                              <AksiForm action={batalkanTerbit} tombol="Batalkan Tagihan" varian="bahaya" className="mt-2">
                                <input type="hidden" name="id" value={t.id} />
                                <input aria-label="Alasan pembatalan" name="alasan" required minLength={5} placeholder="Alasan pembatalan" className={inputClass} />
                              </AksiForm>
                            </details>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>
        </>
      )}
    </>
  );
}

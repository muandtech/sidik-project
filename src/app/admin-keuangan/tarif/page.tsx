import type { Metadata } from "next";
import { imporGolongan, simpanJenisBiaya, simpanTarif, tambahGolongan, tetapkanGolongan } from "@/app/actions/tarif";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";
import { getJenisBiaya, getTarifBerlaku } from "@/lib/tarif";

export const metadata: Metadata = { title: "Tarif UKT" };

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S4-01: golongan & tarif UKT per prodi dan angkatan, penetapan golongan per mahasiswa, jenis biaya lain.
export default async function TarifPage({ searchParams }: PageProps<"/admin-keuangan/tarif">) {
  await requireIzin("tagihan", "R");
  const params = await searchParams;
  const q = satu(params.q).trim();
  const tanpaGol = satu(params.tanpa) === "1";
  const [golongan, prodi, tarif, biaya, riwayat, mhs] = await Promise.all([
    query<{ id: number; kode: string; nama: string; jumlah: number }>(
      "SELECT g.id, g.kode, g.nama, (SELECT COUNT(*) FROM mahasiswa m WHERE m.golongan_ukt_id = g.id AND m.status_akademik IN ('aktif','cuti')) AS jumlah FROM golongan_ukt g WHERE g.aktif = 1 ORDER BY g.kode",
    ),
    query<{ id: number; nama: string }>("SELECT id, CONCAT(jenjang, ' ', nama) AS nama FROM prodi WHERE aktif = 1 ORDER BY nama"),
    getTarifBerlaku(),
    getJenisBiaya(),
    query<{ id: number; prodi: string; angkatan: number; golongan: string; nominal: string; berlaku_sejak: string; oleh: string | null }>(
      `SELECT t.id, p.nama AS prodi, t.angkatan, g.kode AS golongan, t.nominal, t.berlaku_sejak, COALESCE(u.nama, u.username) AS oleh
         FROM tarif_ukt t JOIN prodi p ON p.id = t.prodi_id JOIN golongan_ukt g ON g.id = t.golongan_id LEFT JOIN users u ON u.id = t.dibuat_oleh
        ORDER BY t.berlaku_sejak DESC, t.id DESC LIMIT 30`,
    ),
    query<{ id: number; nim: string; nama: string; prodi: string; angkatan: number; status_akademik: string; golongan: string | null }>(
      `SELECT m.id, m.nim, m.nama, p.nama AS prodi, m.angkatan, m.status_akademik, g.kode AS golongan
         FROM mahasiswa m JOIN prodi p ON p.id = m.prodi_id LEFT JOIN golongan_ukt g ON g.id = m.golongan_ukt_id
        WHERE m.status_akademik IN ('aktif','cuti') ${tanpaGol ? "AND m.golongan_ukt_id IS NULL" : ""} ${q ? "AND (m.nim LIKE ? OR m.nama LIKE ?)" : ""}
        ORDER BY p.nama, m.angkatan DESC, m.nim LIMIT 300`,
      q ? [`%${q}%`, `%${q}%`] : [],
    ),
  ]);
  const tahun = new Date().getFullYear();

  return (
    <>
      <PageHeader boxed title="Golongan & Tarif UKT" description="Tarif baru tidak menimpa tarif lama: riwayat tersimpan, tagihan yang sudah terbit tidak berubah." />

      <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardHeader title="Golongan UKT" />
          <div className="space-y-3 p-4 pt-2 sm:p-5 sm:pt-2">
            <ul className="divide-y divide-line text-sm">
              {golongan.map((g) => (
                <li key={g.id} className="flex justify-between py-1.5">
                  <span><span className="font-semibold">{g.kode}</span> · {g.nama}</span>
                  <span className="text-xs text-muted">{g.jumlah} mahasiswa</span>
                </li>
              ))}
            </ul>
            <AksiForm action={tambahGolongan} tombol="Tambah Golongan" varian="biasa" resetSukses>
              <div className="grid grid-cols-[80px_1fr] gap-2">
                <input aria-label="Kode golongan" name="kode" required maxLength={10} placeholder="VI" className={inputClass} />
                <input aria-label="Nama golongan" name="nama" required maxLength={80} placeholder="Golongan VI" className={inputClass} />
              </div>
            </AksiForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="Atur Tarif" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <AksiForm action={simpanTarif} tombol="Simpan Tarif">
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Program studi" htmlFor="tf-prodi">
                  <select id="tf-prodi" name="prodi_id" required className={inputClass}>
                    {prodi.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
                  </select>
                </Field>
                <Field label="Angkatan" htmlFor="tf-angkatan">
                  <input id="tf-angkatan" name="angkatan" type="number" required min={2000} max={2100} defaultValue={tahun} className={inputClass} />
                </Field>
                <Field label="Golongan" htmlFor="tf-gol">
                  <select id="tf-gol" name="golongan_id" required className={inputClass}>
                    {golongan.map((g) => <option key={g.id} value={g.id}>{g.kode}</option>)}
                  </select>
                </Field>
                <Field label="Nominal per semester (Rp)" htmlFor="tf-nominal">
                  <input id="tf-nominal" name="nominal" inputMode="numeric" required placeholder="4500000" className={inputClass} />
                </Field>
              </div>
            </AksiForm>
            <div className="mt-4 overflow-x-auto">
              {tarif.length === 0 ? (
                <EmptyState>Belum ada tarif.</EmptyState>
              ) : (
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead>
                    <tr className="bg-canvas text-[13px] font-semibold">
                      <th scope="col" className="px-3 py-2">Prodi</th>
                      <th scope="col" className="px-3 py-2">Angkatan</th>
                      <th scope="col" className="px-3 py-2">Golongan</th>
                      <th scope="col" className="px-3 py-2 text-right">Tarif Berlaku</th>
                      <th scope="col" className="px-3 py-2">Sejak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {tarif.map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2">{t.prodi}</td>
                        <td className="px-3 py-2">{t.angkatan}</td>
                        <td className="px-3 py-2">{t.golongan}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatRupiah(t.nominal)}</td>
                        <td className="px-3 py-2 text-xs text-muted">{formatTanggal(t.berlaku_sejak)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {riwayat.length > tarif.length && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-muted">Riwayat perubahan tarif</summary>
                <ul className="mt-2 divide-y divide-line text-xs">
                  {riwayat.map((r) => (
                    <li key={r.id} className="py-1">{formatTanggal(r.berlaku_sejak, true)} · {r.prodi} {r.angkatan} gol. {r.golongan} → {formatRupiah(r.nominal)} · {r.oleh ?? "-"}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </Card>
      </div>

      <Card className="mb-5">
        <CardHeader title="Jenis Biaya Lain" />
        <div className="space-y-3 p-4 pt-2 sm:p-5 sm:pt-2">
          {biaya.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {biaya.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className={b.aktif ? "" : "text-muted line-through"}>
                    <span className="font-semibold">{b.kode}</span> · {b.nama} · {formatRupiah(b.nominal)}
                    {b.semester ? ` · hanya semester ${b.semester}` : ""}
                  </span>
                  <AksiForm action={simpanJenisBiaya} tombol={b.aktif ? "Nonaktifkan" : "Aktifkan"} varian="biasa" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                    <input type="hidden" name="id" value={b.id} />
                    <input type="hidden" name="kode" value={b.kode} />
                    <input type="hidden" name="nama" value={b.nama} />
                    <input type="hidden" name="nominal" value={Number(b.nominal)} />
                    <input type="hidden" name="semester" value={b.semester ?? ""} />
                    <input type="hidden" name="aktif" value={b.aktif ? "0" : "1"} />
                  </AksiForm>
                </li>
              ))}
            </ul>
          )}
          <AksiForm action={simpanJenisBiaya} tombol="Tambah Jenis Biaya" resetSukses>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Kode" htmlFor="jb-kode"><input id="jb-kode" name="kode" required maxLength={20} placeholder="KKN" className={inputClass} /></Field>
              <Field label="Nama biaya" htmlFor="jb-nama"><input id="jb-nama" name="nama" required maxLength={80} placeholder="Biaya KKN" className={inputClass} /></Field>
              <Field label="Nominal (Rp)" htmlFor="jb-nominal"><input id="jb-nominal" name="nominal" inputMode="numeric" required className={inputClass} /></Field>
              <Field label="Hanya semester (opsional)" htmlFor="jb-smt"><input id="jb-smt" name="semester" type="number" min={1} max={14} className={inputClass} /></Field>
            </div>
          </AksiForm>
        </div>
      </Card>

      <Card>
        <CardHeader title="Penetapan Golongan Mahasiswa" />
        <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
          <div className="grid gap-4 lg:grid-cols-2">
            <AksiForm id="gol-massal" action={tetapkanGolongan} tombol="Tetapkan ke yang dicentang">
              <Field label="Golongan" htmlFor="gol-massal-pilih" className="max-w-xs">
                <select id="gol-massal-pilih" name="golongan_id" required className={inputClass}>
                  {golongan.map((g) => <option key={g.id} value={g.id}>{g.kode} — {g.nama}</option>)}
                </select>
              </Field>
            </AksiForm>
            <AksiForm action={imporGolongan} tombol="Impor CSV" varian="biasa" resetSukses>
              <Field label="Impor golongan (CSV: nim;golongan)" htmlFor="gol-impor">
                <input id="gol-impor" type="file" name="berkas" accept=".csv,text/csv" required className="text-sm" />
              </Field>
            </AksiForm>
          </div>
          <form method="get" className="flex flex-wrap items-center gap-3">
            <label htmlFor="gol-q" className="sr-only">Cari mahasiswa</label>
            <input id="gol-q" name="q" defaultValue={q} placeholder="Cari NIM/nama" className={`${inputClass} max-w-xs`} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="tanpa" value="1" defaultChecked={tanpaGol} className="size-4 accent-brand" /> Hanya yang belum bergolongan
            </label>
            <button type="submit" className="rounded-md border border-line px-3 py-2 text-[13px] font-semibold hover:bg-canvas">Terapkan</button>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="bg-canvas text-[13px] font-semibold">
                  <th scope="col" className="w-8 px-3 py-2"><span className="sr-only">Pilih</span></th>
                  <th scope="col" className="px-3 py-2">Mahasiswa</th>
                  <th scope="col" className="px-3 py-2">Prodi</th>
                  <th scope="col" className="px-3 py-2">Angkatan</th>
                  <th scope="col" className="px-3 py-2">Status</th>
                  <th scope="col" className="px-3 py-2">Golongan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {mhs.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2"><input type="checkbox" name="mahasiswa_id" value={m.id} form="gol-massal" aria-label={`Pilih ${m.nama}`} className="size-4 accent-brand" /></td>
                    <td className="px-3 py-2"><span className="font-medium">{m.nama}</span> <span className="text-xs text-muted">{m.nim}</span></td>
                    <td className="px-3 py-2">{m.prodi}</td>
                    <td className="px-3 py-2">{m.angkatan}</td>
                    <td className="px-3 py-2 text-xs capitalize">{m.status_akademik}</td>
                    <td className={`px-3 py-2 font-semibold ${m.golongan ? "" : "text-danger"}`}>{m.golongan ?? "Belum"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </>
  );
}

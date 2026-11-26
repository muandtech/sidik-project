import type { Metadata } from "next";
import Link from "next/link";
import { prosesSurat, simpanJenisSurat } from "@/app/actions/surat";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { punyaIzin, requireIzin } from "@/lib/rbac";
import { PENANDA } from "@/lib/surat";

export const metadata: Metadata = { title: "Layanan Surat" };

const WARNA = { diajukan: "text-gray-600", diproses: "text-amber-700", selesai: "text-success", ditolak: "text-danger" } as const;

// SD-S4-11: BAAK memproses pengajuan surat dan mengatur jenis/template surat.
export default async function SuratStafPage({ searchParams }: PageProps<"/staf/surat">) {
  const user = await requireIzin("surat", "R");
  const params = await searchParams;
  const status = typeof params.status === "string" ? params.status : "aktif";
  const [bolehA, bolehU] = await Promise.all([punyaIzin(user, "surat", "A"), punyaIzin(user, "surat", "U")]);
  const [daftar, jenis] = await Promise.all([
    query<{ id: number; nama_surat: string; keperluan: string | null; status: keyof typeof WARNA; nomor_surat: string | null; nama: string; nim: string; prodi: string; created_at: string }>(
      `SELECT ps.id, js.nama AS nama_surat, ps.keperluan, ps.status, ps.nomor_surat, m.nama, m.nim, p.nama AS prodi, ps.created_at
         FROM pengajuan_surat ps JOIN jenis_surat js ON js.id = ps.jenis_surat_id JOIN mahasiswa m ON m.id = ps.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
        ${status === "aktif" ? "WHERE ps.status IN ('diajukan','diproses')" : status ? "WHERE ps.status = ?" : ""}
        ORDER BY ps.id DESC LIMIT 200`,
      status && status !== "aktif" ? [status] : [],
    ),
    query<{ id: number; kode: string; nama: string; template: string; perlu_keperluan: number; aktif: number }>("SELECT * FROM jenis_surat ORDER BY nama"),
  ]);
  return (
    <>
      <PageHeader boxed title="Layanan Surat Mahasiswa" description="Proses pengajuan: diajukan → diproses → terbit (nomor & PDF ber-QR) atau ditolak." />
      <Card className="mb-5">
        <nav aria-label="Filter status" className="flex flex-wrap gap-2 border-b border-line p-4 sm:px-5">
          {[["aktif", "Perlu diproses"], ["selesai", "Selesai"], ["ditolak", "Ditolak"], ["", "Semua"]].map(([v, l]) => (
            <Link key={l} href={`?status=${v}`} aria-current={status === v ? "page" : undefined} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${status === v ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>{l}</Link>
          ))}
        </nav>
        <div className="p-4 sm:p-5">
          {daftar.length === 0 ? <EmptyState>Tidak ada pengajuan.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {daftar.map((d) => (
                <li key={d.id} className="grid gap-2 py-3 md:grid-cols-[1fr_320px]">
                  <div>
                    <p className="font-semibold">{d.nama_surat} · {d.nama} <span className="text-xs font-normal text-muted">{d.nim} · {d.prodi}</span></p>
                    <p className="text-xs text-muted">{d.keperluan ?? "-"} · {formatTanggal(d.created_at, true)}{d.nomor_surat && ` · No. ${d.nomor_surat}`}</p>
                    <p className={`text-[11px] font-bold uppercase ${WARNA[d.status]}`}>{d.status}</p>
                  </div>
                  <div className="space-y-2">
                    {d.status === "selesai" && <Link href={`/staf/surat/${d.id}/cetak`} className="text-[13px] font-semibold text-brand hover:underline">Lihat / cetak surat</Link>}
                    {bolehA && (d.status === "diajukan" || d.status === "diproses") && (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {d.status === "diajukan" && (
                            <AksiForm action={prosesSurat} tombol="Proses" varian="biasa"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="aksi" value="proses" /></AksiForm>
                          )}
                          <AksiForm action={prosesSurat} tombol="Terbitkan Surat"><input type="hidden" name="id" value={d.id} /><input type="hidden" name="aksi" value="terbit" /></AksiForm>
                        </div>
                        <details>
                          <summary className="cursor-pointer text-xs font-semibold text-danger">Tolak</summary>
                          <AksiForm action={prosesSurat} tombol="Tolak" varian="bahaya" className="mt-2">
                            <input type="hidden" name="id" value={d.id} /><input type="hidden" name="aksi" value="tolak" />
                            <input aria-label="Alasan penolakan" name="catatan" required minLength={5} placeholder="Alasan" className={inputClass} />
                          </AksiForm>
                        </details>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      {bolehU && (
        <Card>
          <CardHeader title="Jenis Surat & Template" />
          <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
            <p className="text-xs text-muted">Penanda yang tersedia: {PENANDA.map((p) => `{{${p}}}`).join(" ")}</p>
            {[...jenis, null].map((j) => (
              <details key={j?.id ?? "baru"} className="rounded-lg border border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold">{j ? `${j.kode} · ${j.nama}${j.aktif ? "" : " (nonaktif)"}` : "+ Jenis surat baru"}</summary>
                <AksiForm action={simpanJenisSurat} tombol="Simpan" className="mt-3" resetSukses={!j}>
                  {j && <input type="hidden" name="id" value={j.id} />}
                  <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
                    <Field label="Kode" htmlFor={`js-k-${j?.id ?? 0}`}><input id={`js-k-${j?.id ?? 0}`} name="kode" required maxLength={20} defaultValue={j?.kode} className={inputClass} /></Field>
                    <Field label="Nama surat" htmlFor={`js-n-${j?.id ?? 0}`}><input id={`js-n-${j?.id ?? 0}`} name="nama" required maxLength={120} defaultValue={j?.nama} className={inputClass} /></Field>
                  </div>
                  <Field label="Template isi" htmlFor={`js-t-${j?.id ?? 0}`}><textarea id={`js-t-${j?.id ?? 0}`} name="template" required rows={7} defaultValue={j?.template} className={inputClass} /></Field>
                  <div className="flex flex-wrap gap-5 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" name="perlu_keperluan" value="1" defaultChecked={j ? Boolean(j.perlu_keperluan) : true} className="size-4 accent-brand" /> Wajib isi keperluan</label>
                    {j && <label className="flex items-center gap-2"><input type="checkbox" name="aktif" value="0" defaultChecked={!j.aktif} className="size-4 accent-brand" /> Nonaktifkan</label>}
                  </div>
                </AksiForm>
              </details>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}

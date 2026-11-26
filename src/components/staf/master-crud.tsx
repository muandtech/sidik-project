import Link from "next/link";
import { hapusMaster, simpanMaster, ubahStatusAktif } from "@/app/actions/master";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { MASTER, resolveOpsi, type EntitasMaster, type JenisMaster } from "@/lib/master";
import { punyaIzin } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";

type Baris = Record<string, string | number | null> & { id: number; aktif: number };

/**
 * Satu seksi CRUD data master: form tambah/ubah (?edit=<jenis>-<id>), pencarian (?q), dan tabel.
 * Tombol mengikuti izin role aktif; server action memeriksa izin lagi.
 */
export async function MasterSeksi({
  jenis,
  user,
  params,
  pilihBaris,
}: {
  jenis: JenisMaster;
  user: SessionUser;
  params: Record<string, string | string[] | undefined>;
  /** Bila diisi, tiap baris diberi checkbox bernama ini (dipakai aksi massal). */
  pilihBaris?: string;
}) {
  const def: EntitasMaster = MASTER[jenis];
  const [bolehC, bolehU, bolehD] = await Promise.all([
    punyaIzin(user, "master", "C"),
    punyaIzin(user, "master", "U"),
    punyaIzin(user, "master", "D"),
  ]);
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const editKey = typeof params.edit === "string" ? params.edit : "";
  const editId = editKey.startsWith(`${jenis}-`) ? Number(editKey.slice(jenis.length + 1)) : 0;

  const where = q && def.cari ? `WHERE ${def.cari.map((c) => `${c} LIKE ?`).join(" OR ")}` : "";
  const rows = await query<Baris>(`${def.daftarSql} ${where} ORDER BY 2 LIMIT 300`, q && def.cari ? def.cari.map(() => `%${q}%`) : []);
  const edit = editId ? await queryOne<Record<string, unknown>>(`SELECT * FROM ${def.tabel} WHERE id = ?`, [editId]) : null;
  const opsi = await Promise.all(def.fields.map((f) => resolveOpsi(f)));
  const adaAktif = jenis !== "mahasiswa";

  const form = (bolehC || (edit && bolehU)) && (
    <AksiForm action={simpanMaster} tombol={edit ? "Simpan Perubahan" : `Tambah ${def.judul}`} resetSukses={!edit}>
      <input type="hidden" name="_jenis" value={jenis} />
      {edit && <input type="hidden" name="id" value={editId} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {def.fields.map((f, i) => {
          const id = `${jenis}-${f.name}`;
          const nilai = edit?.[f.name];
          return (
            <Field key={f.name} label={`${f.label}${f.required ? "" : " (opsional)"}`} htmlFor={id} bantuan={f.bantuan}>
              {f.type === "select" ? (
                <select id={id} name={f.name} required={f.required} defaultValue={nilai == null ? "" : String(nilai)} className={inputClass}>
                  <option value="">{f.required ? "Pilih…" : "—"}</option>
                  {opsi[i].map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={id}
                  name={f.name}
                  type={f.type}
                  required={f.required}
                  maxLength={f.type === "number" ? undefined : f.max}
                  min={f.type === "number" ? f.min : undefined}
                  max={f.type === "number" ? f.max : undefined}
                  defaultValue={nilai == null ? "" : String(nilai)}
                  className={inputClass}
                />
              )}
            </Field>
          );
        })}
      </div>
    </AksiForm>
  );

  return (
    <Card className="mb-5" >
      <CardHeader title={def.judul} action={<span className="text-xs text-muted">{rows.length} data</span>} />
      <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
        {form && (
          <details open={Boolean(edit)} className="rounded-lg border border-line p-3 sm:p-4" id={`form-${jenis}`}>
            <summary className="cursor-pointer text-sm font-semibold text-brand">
              {edit ? `Ubah ${def.judul}: ${String(edit.nama ?? edit.kode ?? editId)}` : `+ Tambah ${def.judul}`}
            </summary>
            <div className="mt-3">{form}</div>
            {edit && (
              <Link href="?" className="mt-2 inline-block text-xs font-semibold text-muted hover:underline">
                Batal mengubah
              </Link>
            )}
          </details>
        )}
        {def.cari && (
          <form method="get" className="flex gap-2">
            <label htmlFor={`cari-${jenis}`} className="sr-only">
              Cari {def.judul}
            </label>
            <input id={`cari-${jenis}`} name="q" defaultValue={q} placeholder={`Cari ${def.judul.toLowerCase()}…`} className={`${inputClass} max-w-xs`} />
            <button type="submit" className="rounded-md border border-line px-3 text-[13px] font-semibold hover:bg-canvas">
              Cari
            </button>
          </form>
        )}
        {rows.length === 0 ? (
          <EmptyState>{q ? "Tidak ada data yang cocok." : `Belum ada data ${def.judul.toLowerCase()}.`}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="bg-canvas text-[13px] font-semibold">
                  {pilihBaris && <th scope="col" className="w-8 px-3 py-2.5"><span className="sr-only">Pilih</span></th>}
                  {def.kolom.map((k) => (
                    <th key={k.key} scope="col" className={`px-3 py-2.5 ${k.kanan ? "text-right" : ""}`}>
                      {k.label}
                    </th>
                  ))}
                  {adaAktif && <th scope="col" className="px-3 py-2.5">Status</th>}
                  {(bolehU || bolehD) && <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className={`align-top ${adaAktif && !r.aktif ? "text-muted" : ""}`}>
                    {pilihBaris && (
                      <td className="px-3 py-2.5">
                        <input type="checkbox" name={pilihBaris} value={r.id} form="aksi-massal" aria-label={`Pilih ${r.nama ?? r.id}`} className="size-4 accent-brand" />
                      </td>
                    )}
                    {def.kolom.map((k, i) => (
                      <td key={k.key} className={`px-3 py-2.5 ${k.kanan ? "text-right" : ""} ${i === 1 ? "font-medium text-ink" : ""}`}>
                        {r[k.key] ?? "-"}
                      </td>
                    ))}
                    {adaAktif && (
                      <td className="px-3 py-2.5">
                        <span className={`text-[11px] font-bold uppercase ${r.aktif ? "text-success" : "text-muted"}`}>
                          {r.aktif ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                    )}
                    {(bolehU || bolehD) && (
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-1">
                          {bolehU && (
                            <Link href={`?edit=${jenis}-${r.id}#form-${jenis}`} className="text-[13px] font-semibold text-brand hover:underline">
                              Ubah
                            </Link>
                          )}
                          {bolehU && adaAktif && (
                            <AksiForm action={ubahStatusAktif} tombol={r.aktif ? "Nonaktifkan" : "Aktifkan"} varian="biasa" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                              <input type="hidden" name="_jenis" value={jenis} />
                              <input type="hidden" name="id" value={r.id} />
                              <input type="hidden" name="aktif" value={r.aktif ? "0" : "1"} />
                            </AksiForm>
                          )}
                          {bolehD && (
                            <AksiForm
                              action={hapusMaster}
                              tombol="Hapus"
                              varian="bahaya"
                              konfirmasi={`Hapus ${def.judul.toLowerCase()} ini? Data yang sudah dipakai tidak dapat dihapus.`}
                              className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs"
                            >
                              <input type="hidden" name="_jenis" value={jenis} />
                              <input type="hidden" name="id" value={r.id} />
                            </AksiForm>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

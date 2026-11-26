import { putuskanKeringanan } from "@/app/actions/keringanan";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatRupiah, formatTanggal, tanggalHariIniWib } from "@/lib/format";

const LABEL = { cicilan: "Cicilan", keringanan: "Keringanan UKT", dispensasi: "Dispensasi" } as const;
const WARNA = { diajukan: "text-amber-700", disetujui: "text-success", ditolak: "text-danger" } as const;

/** Daftar & keputusan pengajuan cicilan/keringanan/dispensasi (SD-S4-08); dipakai Admin Keuangan dan pimpinan. */
export async function KeringananAdmin({ status }: { status: string }) {
  const daftar = await query<{
    id: number;
    jenis: keyof typeof LABEL;
    alasan: string;
    jumlah_termin: number | null;
    nominal_diminta: string | null;
    berkas: string | null;
    status: keyof typeof WARNA;
    catatan_keputusan: string | null;
    nominal_baru: string | null;
    created_at: string;
    diproses_at: string | null;
    no_tagihan: string;
    jumlah: string;
    dibayar: string;
    nim: string;
    nama: string;
    prodi: string;
    oleh: string | null;
  }>(
    `SELECT p.id, p.jenis, p.alasan, p.jumlah_termin, p.nominal_diminta, p.berkas, p.status, p.catatan_keputusan, p.nominal_baru,
            p.created_at, p.diproses_at, t.no_tagihan, t.jumlah, t.dibayar, m.nim, m.nama, pr.nama AS prodi, COALESCE(u.nama, u.username) AS oleh
       FROM pengajuan_keringanan p JOIN tagihan t ON t.id = p.tagihan_id JOIN mahasiswa m ON m.id = t.mahasiswa_id
       JOIN prodi pr ON pr.id = m.prodi_id LEFT JOIN users u ON u.id = p.diproses_oleh
      ${status ? "WHERE p.status = ?" : ""}
      ORDER BY p.status = 'diajukan' DESC, p.created_at DESC LIMIT 200`,
    status ? [status] : [],
  );
  const hariIni = tanggalHariIniWib();
  return (
    <>
      <PageHeader boxed title="Cicilan, Keringanan & Dispensasi" description="Pengajuan mahasiswa beserta alasan dan dokumen pendukung." />
      <Card>
        <nav aria-label="Filter status" className="flex flex-wrap gap-2 border-b border-line p-4 sm:px-5">
          {[["diajukan", "Menunggu"], ["disetujui", "Disetujui"], ["ditolak", "Ditolak"], ["", "Semua"]].map(([v, l]) => (
            <a key={l} href={`?status=${v}`} aria-current={status === v ? "page" : undefined} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${status === v ? "border-brand bg-brand text-white" : "border-line hover:bg-canvas"}`}>
              {l}
            </a>
          ))}
        </nav>
        <CardHeader title={`${daftar.length} Pengajuan`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {daftar.length === 0 ? (
            <EmptyState>Tidak ada pengajuan.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {daftar.map((p) => (
                <li key={p.id} className="grid gap-3 py-4 lg:grid-cols-[1fr_340px]">
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold">
                      {LABEL[p.jenis]} · {p.nama} <span className="text-xs font-normal text-muted">{p.nim} · {p.prodi}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {p.no_tagihan} · tagihan {formatRupiah(p.jumlah)} · dibayar {formatRupiah(p.dibayar)} · diajukan {formatTanggal(p.created_at, true)}
                    </p>
                    {p.jumlah_termin && <p className="text-xs">Diminta: {p.jumlah_termin}× cicilan</p>}
                    {p.nominal_diminta !== null && <p className="text-xs">Diminta: tagihan menjadi {formatRupiah(p.nominal_diminta)}</p>}
                    <p className="mt-1 text-[13px] whitespace-pre-line text-gray-700">{p.alasan}</p>
                    {p.berkas && <a href={`/api/berkas/keringanan/${p.id}`} target="_blank" rel="noopener" className="text-[13px] font-semibold text-brand hover:underline">Buka dokumen pendukung</a>}
                  </div>
                  <div>
                    {p.status === "diajukan" ? (
                      <div className="space-y-3">
                        <AksiForm action={putuskanKeringanan} tombol="Setujui">
                          <input type="hidden" name="id" value={p.id} />
                          <input type="hidden" name="keputusan" value="setuju" />
                          {p.jenis === "cicilan" && (
                            <div className="grid grid-cols-2 gap-2">
                              <Field label="Jumlah termin" htmlFor={`k-n-${p.id}`}>
                                <input id={`k-n-${p.id}`} name="jumlah_termin" type="number" min={2} defaultValue={p.jumlah_termin ?? 2} className={inputClass} />
                              </Field>
                              <Field label="Cicilan pertama" htmlFor={`k-m-${p.id}`}>
                                <input id={`k-m-${p.id}`} name="mulai" type="date" required defaultValue={hariIni} className={inputClass} />
                              </Field>
                            </div>
                          )}
                          {p.jenis === "keringanan" && (
                            <Field label="Nominal tagihan baru (Rp)" htmlFor={`k-nb-${p.id}`}>
                              <input id={`k-nb-${p.id}`} name="nominal_baru" inputMode="numeric" required defaultValue={p.nominal_diminta ? Number(p.nominal_diminta) : ""} className={inputClass} />
                            </Field>
                          )}
                          {p.jenis === "dispensasi" && (
                            <Field label="Jatuh tempo baru (opsional)" htmlFor={`k-jt-${p.id}`}>
                              <input id={`k-jt-${p.id}`} name="jatuh_tempo_baru" type="date" className={inputClass} />
                            </Field>
                          )}
                          <input aria-label="Catatan (opsional)" name="catatan" placeholder="Catatan (opsional)" maxLength={255} className={inputClass} />
                        </AksiForm>
                        <details>
                          <summary className="cursor-pointer text-xs font-semibold text-danger">Tolak</summary>
                          <AksiForm action={putuskanKeringanan} tombol="Tolak Pengajuan" varian="bahaya" className="mt-2">
                            <input type="hidden" name="id" value={p.id} />
                            <input type="hidden" name="keputusan" value="tolak" />
                            <input aria-label="Alasan penolakan" name="catatan" required minLength={5} placeholder="Alasan penolakan" className={inputClass} />
                          </AksiForm>
                        </details>
                      </div>
                    ) : (
                      <p className="text-sm">
                        <span className={`text-[11px] font-bold uppercase ${WARNA[p.status]}`}>{p.status}</span>
                        <span className="block text-xs text-muted">{p.oleh ?? "-"} · {formatTanggal(p.diproses_at, true)}</span>
                        {p.nominal_baru && <span className="block text-xs">Nominal baru {formatRupiah(p.nominal_baru)}</span>}
                        {p.catatan_keputusan && <span className="block text-xs">{p.catatan_keputusan}</span>}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import { prosesPerubahanData } from "@/app/actions/profil";
import { KOLOM_IDENTITAS } from "@/lib/profil";
import { prosesCuti, ubahStatusMahasiswa } from "@/app/actions/status";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal, formatTanggalPanjang, tanggalHariIniWib } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Status & Cuti Mahasiswa" };

// SD-S4-12 / FR-AK-18: pengajuan cuti dan perubahan status mahasiswa dengan tanggal efektif.
export default async function StatusMahasiswaPage() {
  await requireIzin("master", "U");
  const [cuti, mahasiswa, riwayat, perubahan] = await Promise.all([
    query<{ id: number; nama: string; nim: string; prodi: string; alasan: string; created_at: string; ta: string }>(
      `SELECT c.id, m.nama, m.nim, p.nama AS prodi, c.alasan, c.created_at, CONCAT(ta.periode, ' ', ta.tahun) AS ta
         FROM pengajuan_cuti c JOIN mahasiswa m ON m.id = c.mahasiswa_id JOIN prodi p ON p.id = m.prodi_id
         JOIN tahun_akademik ta ON ta.id = c.tahun_akademik_id WHERE c.status = 'diajukan' ORDER BY c.id`,
    ),
    query<{ id: number; label: string }>("SELECT id, CONCAT(nim, ' · ', nama, ' (', status_akademik, ')') AS label FROM mahasiswa ORDER BY nim"),
    query<{ id: number; nama: string; nim: string; status_lama: string; status_baru: string; tanggal_efektif: string; alasan: string | null; oleh: string | null }>(
      `SELECT r.id, m.nama, m.nim, r.status_lama, r.status_baru, r.tanggal_efektif, r.alasan, COALESCE(u.nama, u.username) AS oleh
         FROM riwayat_status_mahasiswa r JOIN mahasiswa m ON m.id = r.mahasiswa_id LEFT JOIN users u ON u.id = r.oleh ORDER BY r.id DESC LIMIT 50`,
    ),
    query<{ id: number; nama: string; nim: string; data_baru: string; data_lama: string; alasan: string; berkas: string | null; created_at: string }>(
      `SELECT p.id, m.nama, m.nim, p.data_baru, p.data_lama, p.alasan, p.berkas, p.created_at FROM pengajuan_perubahan_data p
         JOIN mahasiswa m ON m.id = p.mahasiswa_id WHERE p.status = 'diajukan' ORDER BY p.id`,
    ),
  ]);
  return (
    <>
      <PageHeader boxed title="Status, Cuti & Perubahan Data" description="Status: aktif, cuti, nonaktif, lulus, keluar. Setiap perubahan tercatat dengan tanggal efektif." />
      <Card className="mb-5">
        <CardHeader title={`Pengajuan Cuti (${cuti.length})`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {cuti.length === 0 ? <EmptyState>Tidak ada pengajuan cuti.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {cuti.map((c) => (
                <li key={c.id} className="grid gap-2 py-3 md:grid-cols-[1fr_300px]">
                  <div><p className="font-semibold">{c.nama} <span className="text-xs font-normal text-muted">{c.nim} · {c.prodi} · {c.ta}</span></p><p className="text-[13px] text-gray-700">{c.alasan}</p><p className="text-xs text-muted">{formatTanggal(c.created_at, true)}</p></div>
                  <div className="space-y-2">
                    <AksiForm action={prosesCuti} tombol="Setujui Cuti"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="keputusan" value="setuju" /></AksiForm>
                    <details><summary className="cursor-pointer text-xs font-semibold text-danger">Tolak</summary>
                      <AksiForm action={prosesCuti} tombol="Tolak" varian="bahaya" className="mt-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="keputusan" value="tolak" /><input aria-label="Alasan" name="catatan" required minLength={5} placeholder="Alasan" className={inputClass} /></AksiForm>
                    </details>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <Card className="mb-5">
        <CardHeader title={`Pengajuan Perubahan Data (${perubahan.length})`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {perubahan.length === 0 ? <EmptyState>Tidak ada pengajuan.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {perubahan.map((p) => {
                const baru = JSON.parse(p.data_baru) as Record<string, string>;
                const lama = JSON.parse(p.data_lama) as Record<string, string | null>;
                return (
                  <li key={p.id} className="grid gap-2 py-3 md:grid-cols-[1fr_300px]">
                    <div>
                      <p className="font-semibold">{p.nama} <span className="text-xs font-normal text-muted">{p.nim} · {formatTanggal(p.created_at, true)}</span></p>
                      <ul className="mt-1 text-xs">{Object.entries(baru).map(([k, v]) => <li key={k}>{KOLOM_IDENTITAS[k as keyof typeof KOLOM_IDENTITAS] ?? k}: <span className="text-muted line-through">{lama[k] ?? "-"}</span> → <span className="font-semibold">{v}</span></li>)}</ul>
                      <p className="text-xs text-gray-700">Alasan: {p.alasan}</p>
                      {p.berkas && <a href={`/api/berkas/perubahan-data/${p.id}`} target="_blank" rel="noopener" className="text-xs font-semibold text-brand hover:underline">Dokumen pendukung</a>}
                    </div>
                    <div className="space-y-2">
                      <AksiForm action={prosesPerubahanData} tombol="Setujui & Terapkan"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="keputusan" value="setuju" /></AksiForm>
                      <details><summary className="cursor-pointer text-xs font-semibold text-danger">Tolak</summary>
                        <AksiForm action={prosesPerubahanData} tombol="Tolak" varian="bahaya" className="mt-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="keputusan" value="tolak" /><input aria-label="Alasan" name="catatan" required minLength={5} placeholder="Alasan" className={inputClass} /></AksiForm>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
      <Card className="mb-5">
        <CardHeader title="Ubah Status Mahasiswa" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <AksiForm action={ubahStatusMahasiswa} tombol="Simpan Status" resetSukses>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Mahasiswa" htmlFor="st-mhs"><select id="st-mhs" name="mahasiswa_id" required className={inputClass}>{mahasiswa.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></Field>
              <Field label="Status baru" htmlFor="st-status"><select id="st-status" name="status" className={inputClass}>{["aktif", "cuti", "nonaktif", "lulus", "keluar"].map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
              <Field label="Tanggal efektif" htmlFor="st-tgl"><input id="st-tgl" name="tanggal_efektif" type="date" required defaultValue={tanggalHariIniWib()} className={inputClass} /></Field>
              <Field label="Alasan / dasar (SK)" htmlFor="st-alasan"><input id="st-alasan" name="alasan" required minLength={5} maxLength={255} className={inputClass} /></Field>
            </div>
          </AksiForm>
        </div>
      </Card>
      <Card>
        <CardHeader title="Riwayat Perubahan Status" />
        <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
          {riwayat.length === 0 && <li className="py-2 text-muted">Belum ada perubahan.</li>}
          {riwayat.map((r) => <li key={r.id} className="py-2">{r.nama} <span className="text-xs text-muted">{r.nim}</span>: <span className="font-semibold">{r.status_lama} → {r.status_baru}</span> <span className="text-xs text-muted">efektif {formatTanggalPanjang(r.tanggal_efektif)} · {r.alasan ?? "-"} · {r.oleh ?? "-"}</span></li>)}
        </ul>
      </Card>
    </>
  );
}

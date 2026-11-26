import type { Metadata } from "next";
import Link from "next/link";
import { hapusPengumuman, simpanPengumuman } from "@/app/actions/pengumuman";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { getPengaturan } from "@/lib/konfigurasi";
import { punyaIzin, requireIzin } from "@/lib/rbac";
import { LABEL_ROLE } from "@/lib/session";

export const metadata: Metadata = { title: "Kelola Pengumuman" };

const TARGET = { semua: "Semua", mahasiswa: "Mahasiswa", dosen: "Dosen", staf: "Staf/Admin" } as const;

type Baris = {
  id: number;
  judul: string;
  ringkasan: string;
  isi: string;
  kategori_id: number;
  kategori: string;
  target: keyof typeof TARGET;
  target_prodi_id: number | null;
  target_angkatan: number | null;
  prodi: string | null;
  penulis: string;
  lampiran: string | null;
  tanggal_acara: string | null;
  published_at: string;
  terjadwal: number;
};

const keInput = (v: string | null) => (v ? v.slice(0, 16).replace(" ", "T") : "");

// SD-S2-12: CRUD pengumuman dengan kategori, target audiens, lampiran, dan jadwal tayang.
export default async function KelolaPengumumanPage({ searchParams }: PageProps<"/staf/pengumuman">) {
  const user = await requireIzin("pengumuman", "C");
  const params = await searchParams;
  const [bolehU, bolehD, kategori, prodi, pengaturan] = await Promise.all([
    punyaIzin(user, "pengumuman", "U"),
    punyaIzin(user, "pengumuman", "D"),
    query<{ id: number; nama: string }>("SELECT id, nama FROM kategori_pengumuman ORDER BY urutan"),
    query<{ id: number; nama: string }>("SELECT id, CONCAT(jenjang, ' ', nama) AS nama FROM prodi WHERE aktif = 1 ORDER BY nama"),
    getPengaturan(),
  ]);
  const daftar = await query<Baris>(
    `SELECT p.*, k.nama AS kategori, pr.nama AS prodi, p.published_at > NOW() AS terjadwal
       FROM pengumuman p JOIN kategori_pengumuman k ON k.id = p.kategori_id LEFT JOIN prodi pr ON pr.id = p.target_prodi_id
      ORDER BY p.published_at DESC LIMIT 200`,
  );
  const editId = Number(params.edit) || 0;
  const edit = editId && bolehU ? await queryOne<Baris>("SELECT *, 0 AS terjadwal FROM pengumuman WHERE id = ?", [editId]) : null;

  return (
    <>
      <PageHeader boxed title="Kelola Pengumuman" description="Pengumuman tampil di dashboard dan menu Pengumuman sesuai target audiens dan jadwal tayang." />
      <Card className="mb-5">
        <details open={Boolean(edit)} id="form-pengumuman" className="p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-semibold text-brand">{edit ? `Ubah: ${edit.judul}` : "+ Buat Pengumuman"}</summary>
          <AksiForm action={simpanPengumuman} tombol={edit ? "Simpan Perubahan" : "Terbitkan"} className="mt-3" resetSukses={!edit}>
            {edit && <input type="hidden" name="id" value={edit.id} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Judul" htmlFor="pg-judul" className="sm:col-span-2">
                <input id="pg-judul" name="judul" required maxLength={160} defaultValue={edit?.judul} className={inputClass} />
              </Field>
              <Field label="Ringkasan (tampil di daftar)" htmlFor="pg-ringkasan" className="sm:col-span-2">
                <input id="pg-ringkasan" name="ringkasan" required maxLength={255} defaultValue={edit?.ringkasan} className={inputClass} />
              </Field>
              <Field label="Isi pengumuman" htmlFor="pg-isi" className="sm:col-span-2">
                <textarea id="pg-isi" name="isi" required rows={6} defaultValue={edit?.isi} className={inputClass} />
              </Field>
              <Field label="Kategori" htmlFor="pg-kategori">
                <select id="pg-kategori" name="kategori_id" required defaultValue={edit?.kategori_id ?? ""} className={inputClass}>
                  <option value="">Pilih…</option>
                  {kategori.map((k) => (
                    <option key={k.id} value={k.id}>{k.nama}</option>
                  ))}
                </select>
              </Field>
              <Field label="Penulis / unit" htmlFor="pg-penulis">
                <input id="pg-penulis" name="penulis" required maxLength={80} defaultValue={edit?.penulis ?? (user.role === "keuangan" ? pengaturan.kuitansi_penerbit : LABEL_ROLE[user.role])} className={inputClass} />
              </Field>
              <Field label="Target audiens" htmlFor="pg-target">
                <select id="pg-target" name="target" defaultValue={edit?.target ?? "semua"} className={inputClass}>
                  {Object.entries(TARGET).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hanya prodi (mahasiswa)" htmlFor="pg-prodi">
                  <select id="pg-prodi" name="target_prodi_id" defaultValue={edit?.target_prodi_id ?? ""} className={inputClass}>
                    <option value="">Semua prodi</option>
                    {prodi.map((p) => (
                      <option key={p.id} value={p.id}>{p.nama}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Hanya angkatan" htmlFor="pg-angkatan">
                  <input id="pg-angkatan" name="target_angkatan" inputMode="numeric" maxLength={4} placeholder="Semua" defaultValue={edit?.target_angkatan ?? ""} className={inputClass} />
                </Field>
              </div>
              <Field label="Jadwal tayang (kosong = sekarang)" htmlFor="pg-tayang">
                <input id="pg-tayang" name="published_at" type="datetime-local" defaultValue={keInput(edit?.published_at ?? null)} className={inputClass} />
              </Field>
              <Field label="Tanggal acara (untuk Agenda)" htmlFor="pg-acara">
                <input id="pg-acara" name="tanggal_acara" type="datetime-local" defaultValue={keInput(edit?.tanggal_acara ?? null)} className={inputClass} />
              </Field>
              <Field label="Lampiran (URL dokumen, opsional)" htmlFor="pg-lampiran" className="sm:col-span-2">
                <input id="pg-lampiran" name="lampiran" type="url" maxLength={255} placeholder="https://…" defaultValue={edit?.lampiran ?? ""} className={inputClass} />
              </Field>
            </div>
          </AksiForm>
          {edit && (
            <Link href="?" className="mt-2 inline-block text-xs font-semibold text-muted hover:underline">
              Batal mengubah
            </Link>
          )}
        </details>
      </Card>

      <Card>
        <CardHeader title={`${daftar.length} Pengumuman`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {daftar.length === 0 ? (
            <EmptyState>Belum ada pengumuman.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {daftar.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {p.judul}
                      {Boolean(p.terjadwal) && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 uppercase">Terjadwal</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {p.kategori} · untuk {TARGET[p.target]}
                      {p.prodi && ` · ${p.prodi}`}
                      {p.target_angkatan && ` · angkatan ${p.target_angkatan}`} · {p.penulis} · tayang {formatTanggal(p.published_at, true)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-gray-600">{p.ringkasan}</p>
                  </div>
                  <div className="flex items-start gap-3">
                    {bolehU && (
                      <Link href={`?edit=${p.id}#form-pengumuman`} className="text-[13px] font-semibold text-brand hover:underline">
                        Ubah
                      </Link>
                    )}
                    {bolehD && (
                      <AksiForm action={hapusPengumuman} tombol="Hapus" varian="bahaya" konfirmasi="Hapus pengumuman ini?" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                        <input type="hidden" name="id" value={p.id} />
                      </AksiForm>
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

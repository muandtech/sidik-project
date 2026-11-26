import type { Metadata } from "next";
import Link from "next/link";
import { hapusKelas, publikasiKelas, simpanKelas } from "@/app/actions/akademik";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { NAMA_HARI, getDaftarTahunAkademik, labelTA } from "@/lib/akademik";
import { query, queryOne } from "@/lib/db";
import { formatJam } from "@/lib/format";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Kelas & Jadwal" };

type Kelas = {
  id: number;
  mk_id: number;
  kode: string;
  mk: string;
  sks: number;
  semester: number;
  prodi: string;
  nama: string;
  dosen_id: number | null;
  dosen: string | null;
  kuota: number;
  terisi: number;
  dipublikasi: number;
};
type Jadwal = { kelas_id: number; hari: number; jam_mulai: string; jam_selesai: string; ruang_id: number | null; ruang: string | null };

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S2-08: kelas memiliki MK, dosen, kuota, hari, jam, ruang; bentrok ruang/dosen ditolak.
export default async function KelasPage({ searchParams }: PageProps<"/staf/kelas">) {
  const user = await requireIzin("jadwal", "R");
  const params = await searchParams;
  const [bolehC, bolehU, bolehD] = await Promise.all([
    punyaIzin(user, "jadwal", "C"),
    punyaIzin(user, "jadwal", "U"),
    punyaIzin(user, "jadwal", "D"),
  ]);
  // Tanpa izin mengelola jadwal, dosen hanya melihat kelas yang diampunya ("R sendiri").
  const hanyaSendiri = !bolehC && (user.role === "dosen" || user.role === "kaprodi");

  const daftarTA = await getDaftarTahunAkademik();
  const ta = daftarTA.find((t) => String(t.id) === satu(params.ta)) ?? daftarTA.find((t) => t.aktif) ?? daftarTA[0];
  const prodi = await query<{ id: number; nama: string }>("SELECT id, CONCAT(jenjang, ' ', nama) AS nama FROM prodi WHERE aktif = 1 ORDER BY nama");
  const prodiId = Number(satu(params.prodi)) || 0;
  const q = satu(params.q).trim();

  if (!ta) {
    return (
      <>
        <PageHeader boxed title="Kelas & Jadwal" />
        <EmptyState>Belum ada tahun akademik. Tambahkan di menu Tahun & Kalender Akademik.</EmptyState>
      </>
    );
  }

  const syarat = ["kl.tahun_akademik_id = ?"];
  const nilai: unknown[] = [ta.id];
  if (prodiId) {
    syarat.push("ku.prodi_id = ?");
    nilai.push(prodiId);
  }
  if (q) {
    syarat.push("(mk.kode LIKE ? OR mk.nama LIKE ? OR d.nama LIKE ?)");
    nilai.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (hanyaSendiri) {
    syarat.push("kl.dosen_id = ?");
    nilai.push(user.dosenId ?? 0);
  }
  const kelas = await query<Kelas>(
    `SELECT kl.id, kl.mk_id, mk.kode, mk.nama AS mk, mk.sks, mk.semester, p.nama AS prodi, kl.nama, kl.dosen_id, d.nama AS dosen,
            kl.kuota, kl.terisi, kl.dipublikasi
       FROM kelas kl
       JOIN mata_kuliah mk ON mk.id = kl.mk_id
       JOIN kurikulum ku ON ku.id = mk.kurikulum_id
       JOIN prodi p ON p.id = ku.prodi_id
       LEFT JOIN dosen d ON d.id = kl.dosen_id
      WHERE ${syarat.join(" AND ")}
      ORDER BY p.nama, mk.semester, mk.kode, kl.nama`,
    nilai,
  );
  const jadwal = kelas.length
    ? await query<Jadwal>(
        `SELECT j.kelas_id, j.hari, j.jam_mulai, j.jam_selesai, j.ruang_id, r.nama AS ruang
           FROM jadwal_kelas j LEFT JOIN ruang r ON r.id = j.ruang_id WHERE j.kelas_id IN (?) ORDER BY j.hari, j.jam_mulai`,
        [kelas.map((k) => k.id)],
      )
    : [];

  const editId = Number(satu(params.edit)) || 0;
  const edit = editId ? (kelas.find((k) => k.id === editId) ?? (await queryOne<Kelas>("SELECT * FROM kelas WHERE id = ?", [editId]))) : null;
  const jadwalEdit = edit ? jadwal.filter((j) => j.kelas_id === edit.id) : [];
  const bolehForm = bolehC || (edit && bolehU);
  const [mk, dosen, ruang] = bolehForm
    ? await Promise.all([
        query<{ id: number; label: string }>(
          `SELECT mk.id, CONCAT(ku.kode, ' · ', mk.kode, ' ', mk.nama, ' (', mk.sks, ' SKS, smt ', mk.semester, ')') AS label
             FROM mata_kuliah mk JOIN kurikulum ku ON ku.id = mk.kurikulum_id
            WHERE mk.aktif = 1 ${prodiId ? "AND ku.prodi_id = ?" : ""} ORDER BY ku.kode, mk.semester, mk.kode`,
          prodiId ? [prodiId] : [],
        ),
        query<{ id: number; nama: string }>("SELECT id, nama FROM dosen WHERE aktif = 1 ORDER BY nama"),
        query<{ id: number; label: string }>("SELECT id, CONCAT(nama, ' (', kapasitas, ')') AS label FROM ruang WHERE aktif = 1 ORDER BY kode"),
      ])
    : [[], [], []];
  const barisJadwal = [...jadwalEdit, ...Array.from({ length: Math.max(1, 3 - jadwalEdit.length) }, () => null)];
  const qs = (extra: Record<string, string | number>) =>
    `?${new URLSearchParams({ ta: String(ta.id), ...(prodiId ? { prodi: String(prodiId) } : {}), ...(q ? { q } : {}), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <>
      <PageHeader
        boxed
        title={hanyaSendiri ? "Jadwal Mengajar" : "Kelas & Jadwal"}
        description={`${labelTA(ta)} · Kelas terpublikasi tampil di penawaran KRS mahasiswa dan dikirim ke E-Learning.`}
      />

      {bolehForm && (
        <Card className="mb-5">
          <details open={Boolean(edit)} id="form-kelas" className="p-4 sm:p-5">
            <summary className="cursor-pointer text-sm font-semibold text-brand">
              {edit ? `Ubah kelas ${edit.nama} — ${"mk" in edit ? edit.mk : ""}` : "+ Tambah Kelas"}
            </summary>
            <AksiForm action={simpanKelas} tombol={edit ? "Simpan Perubahan" : "Tambah Kelas"} className="mt-3" resetSukses={!edit}>
              <input type="hidden" name="tahun_akademik_id" value={ta.id} />
              {edit && <input type="hidden" name="id" value={edit.id} />}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[3fr_1fr_2fr_1fr]">
                <Field label="Mata kuliah" htmlFor="kl-mk">
                  <select id="kl-mk" name="mk_id" required defaultValue={edit?.mk_id ?? ""} className={inputClass}>
                    <option value="">Pilih…</option>
                    {mk.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Nama kelas" htmlFor="kl-nama">
                  <input id="kl-nama" name="nama" required maxLength={10} defaultValue={edit?.nama ?? "A"} className={inputClass} />
                </Field>
                <Field label="Dosen pengampu" htmlFor="kl-dosen">
                  <select id="kl-dosen" name="dosen_id" defaultValue={edit?.dosen_id ?? ""} className={inputClass}>
                    <option value="">— belum ditentukan —</option>
                    {dosen.map((d) => (
                      <option key={d.id} value={d.id}>{d.nama}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Kuota" htmlFor="kl-kuota">
                  <input id="kl-kuota" name="kuota" type="number" min={1} max={500} required defaultValue={edit?.kuota ?? 40} className={inputClass} />
                </Field>
              </div>
              <fieldset className="rounded-md border border-line p-3">
                <legend className="px-1 text-xs font-semibold">Jadwal pertemuan (kosongkan baris yang tidak dipakai)</legend>
                <div className="space-y-2">
                  {barisJadwal.map((j, i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_2fr]">
                      <select aria-label={`Hari baris ${i + 1}`} name="hari" defaultValue={j?.hari ?? ""} className={inputClass}>
                        <option value="">Hari…</option>
                        {NAMA_HARI.slice(1).map((h, k) => (
                          <option key={h} value={k + 1}>{h}</option>
                        ))}
                      </select>
                      <input aria-label={`Jam mulai baris ${i + 1}`} type="time" name="jam_mulai" defaultValue={j ? formatJam(j.jam_mulai) : ""} className={inputClass} />
                      <input aria-label={`Jam selesai baris ${i + 1}`} type="time" name="jam_selesai" defaultValue={j ? formatJam(j.jam_selesai) : ""} className={inputClass} />
                      <select aria-label={`Ruang baris ${i + 1}`} name="ruang_id" defaultValue={j?.ruang_id ?? ""} className={inputClass}>
                        <option value="">Ruang…</option>
                        {ruang.map((r) => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </fieldset>
            </AksiForm>
            {edit && (
              <Link href={qs({})} className="mt-2 inline-block text-xs font-semibold text-muted hover:underline">
                Batal mengubah
              </Link>
            )}
          </details>
        </Card>
      )}

      <Card>
        <form method="get" className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:p-5">
          <Field label="Tahun akademik" htmlFor="f-ta">
            <select id="f-ta" name="ta" defaultValue={ta.id} className={inputClass}>
              {daftarTA.map((t) => (
                <option key={t.id} value={t.id}>{labelTA(t)}{t.aktif ? " (aktif)" : ""}</option>
              ))}
            </select>
          </Field>
          <Field label="Prodi" htmlFor="f-prodi">
            <select id="f-prodi" name="prodi" defaultValue={prodiId || ""} className={inputClass}>
              <option value="">Semua prodi</option>
              {prodi.map((p) => (
                <option key={p.id} value={p.id}>{p.nama}</option>
              ))}
            </select>
          </Field>
          <Field label="Cari" htmlFor="f-q">
            <input id="f-q" name="q" defaultValue={q} placeholder="Kode/nama MK atau dosen" className={inputClass} />
          </Field>
          <div className="flex items-end">
            <button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">
              Terapkan
            </button>
          </div>
        </form>
        <CardHeader
          title={`${kelas.length} Kelas`}
          action={
            bolehU && kelas.length > 0 ? (
              <AksiForm id="publikasi-massal" action={publikasiKelas} tombol="Terapkan ke kelas tercentang" varian="biasa">
                <label htmlFor="pub-aksi" className="sr-only">Aksi publikasi</label>
                <select id="pub-aksi" name="dipublikasi" className={`${inputClass} w-auto`}>
                  <option value="1">Publikasikan</option>
                  <option value="0">Tarik dari publikasi</option>
                </select>
              </AksiForm>
            ) : undefined
          }
        />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {kelas.length === 0 ? (
            <EmptyState>Belum ada kelas untuk filter ini.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    {bolehU && <th scope="col" className="w-8 px-3 py-2.5"><span className="sr-only">Pilih</span></th>}
                    <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                    <th scope="col" className="px-3 py-2.5">Kelas</th>
                    <th scope="col" className="px-3 py-2.5">Dosen</th>
                    <th scope="col" className="px-3 py-2.5">Jadwal</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Terisi</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    {(bolehU || bolehD) && <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {kelas.map((k) => (
                    <tr key={k.id} className="align-top">
                      {bolehU && (
                        <td className="px-3 py-2.5">
                          <input type="checkbox" name="id" value={k.id} form="publikasi-massal" aria-label={`Pilih ${k.kode} ${k.nama}`} className="size-4 accent-brand" />
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{k.mk}</span>
                        <span className="block text-xs text-muted">
                          {k.kode} · {k.sks} SKS · smt {k.semester} · {k.prodi}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">{k.nama}</td>
                      <td className="px-3 py-2.5">{k.dosen ?? <span className="text-danger">Belum ada</span>}</td>
                      <td className="px-3 py-2.5 text-xs">
                        {jadwal.filter((j) => j.kelas_id === k.id).map((j, i) => (
                          <span key={i} className="block whitespace-nowrap">
                            {NAMA_HARI[j.hari]} {formatJam(j.jam_mulai)}–{formatJam(j.jam_selesai)} · {j.ruang ?? "-"}
                          </span>
                        ))}
                        {!jadwal.some((j) => j.kelas_id === k.id) && <span className="text-danger">Belum dijadwalkan</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {k.terisi}/{k.kuota}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`text-[11px] font-bold uppercase ${k.dipublikasi ? "text-success" : "text-muted"}`}>
                          {k.dipublikasi ? "Publik" : "Draf"}
                        </span>
                      </td>
                      {(bolehU || bolehD) && (
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-1">
                            {bolehU && (
                              <Link href={`${qs({ edit: k.id })}#form-kelas`} className="text-[13px] font-semibold text-brand hover:underline">
                                Ubah
                              </Link>
                            )}
                            {bolehD && k.terisi === 0 && (
                              <AksiForm action={hapusKelas} tombol="Hapus" varian="bahaya" konfirmasi="Hapus kelas ini?" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                                <input type="hidden" name="id" value={k.id} />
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
    </>
  );
}

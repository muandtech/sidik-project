import type { Metadata } from "next";
import { hapusPrasyarat, tambahPrasyarat } from "@/app/actions/master";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { MasterSeksi } from "@/components/staf/master-crud";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { getSkalaNilai } from "@/lib/akademik";
import { query } from "@/lib/db";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Kurikulum & Mata Kuliah" };

export default async function MataKuliahPage({ searchParams }: PageProps<"/staf/master/mata-kuliah">) {
  const user = await requireIzin("master", "R");
  const params = await searchParams;
  const bolehU = await punyaIzin(user, "master", "U");
  const [mk, prasyarat, skala] = await Promise.all([
    query<{ id: number; label: string }>(
      `SELECT mk.id, CONCAT(ku.kode, ' · ', mk.kode, ' ', mk.nama) AS label FROM mata_kuliah mk
         JOIN kurikulum ku ON ku.id = mk.kurikulum_id WHERE mk.aktif = 1 ORDER BY ku.kode, mk.semester, mk.kode`,
    ),
    query<{ mk_id: number; prasyarat_mk_id: number; mk: string; pra: string; nilai_min: string }>(
      `SELECT ps.mk_id, ps.prasyarat_mk_id, CONCAT(a.kode, ' ', a.nama) AS mk, CONCAT(b.kode, ' ', b.nama) AS pra, ps.nilai_min
         FROM prasyarat_mk ps JOIN mata_kuliah a ON a.id = ps.mk_id JOIN mata_kuliah b ON b.id = ps.prasyarat_mk_id
        ORDER BY a.kode`,
    ),
    getSkalaNilai(),
  ]);
  return (
    <>
      <PageHeader
        boxed
        title="Kurikulum & Mata Kuliah"
        description="Kurikulum berlaku per angkatan; mata kuliah memiliki SKS, semester, jenis, dan prasyarat (FR-AK-02)."
      />
      <MasterSeksi jenis="kurikulum" user={user} params={params} />
      <MasterSeksi jenis="mata-kuliah" user={user} params={params} />
      <Card>
        <CardHeader title="Prasyarat Mata Kuliah" />
        <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2">
          {bolehU && (
            <AksiForm action={tambahPrasyarat} tombol="Simpan Prasyarat">
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_120px]">
                <Field label="Mata kuliah" htmlFor="pra-mk">
                  <select id="pra-mk" name="mk_id" required defaultValue="" className={inputClass}>
                    <option value="">Pilih…</option>
                    {mk.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Wajib lulus lebih dulu" htmlFor="pra-req">
                  <select id="pra-req" name="prasyarat_mk_id" required defaultValue="" className={inputClass}>
                    <option value="">Pilih…</option>
                    {mk.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Nilai minimal" htmlFor="pra-min">
                  <select id="pra-min" name="nilai_min" defaultValue="C" className={inputClass}>
                    {skala.filter((s) => s.lulus).map((s) => (
                      <option key={s.huruf} value={s.huruf}>{s.huruf}</option>
                    ))}
                  </select>
                </Field>
              </div>
            </AksiForm>
          )}
          {prasyarat.length === 0 ? (
            <EmptyState>Belum ada prasyarat.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {prasyarat.map((p) => (
                <li key={`${p.mk_id}-${p.prasyarat_mk_id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-semibold">{p.mk}</span> <span className="text-muted">mensyaratkan</span> {p.pra}{" "}
                    <span className="text-muted">(min. {p.nilai_min})</span>
                  </span>
                  {bolehU && (
                    <AksiForm action={hapusPrasyarat} tombol="Hapus" varian="bahaya" className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                      <input type="hidden" name="mk_id" value={p.mk_id} />
                      <input type="hidden" name="prasyarat_mk_id" value={p.prasyarat_mk_id} />
                    </AksiForm>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

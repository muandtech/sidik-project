import type { Metadata } from "next";
import { tetapkanDosenPa } from "@/app/actions/master";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { ImporForm } from "@/components/staf/impor-form";
import { MasterSeksi } from "@/components/staf/master-crud";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Mahasiswa" };

export default async function MahasiswaPage({ searchParams }: PageProps<"/staf/master/mahasiswa">) {
  const user = await requireIzin("master", "R");
  const [bolehC, bolehU] = await Promise.all([punyaIzin(user, "master", "C"), punyaIzin(user, "master", "U")]);
  const dosen = bolehU
    ? await query<{ id: number; nama: string }>("SELECT id, nama FROM dosen WHERE aktif = 1 ORDER BY nama")
    : [];
  return (
    <>
      <PageHeader boxed title="Data Mahasiswa" description="Mahasiswa baru otomatis mendapat akun login (username = NIM, password awal = NIM)." />
      {bolehC && (
        <Card className="mb-5">
          <CardHeader title="Impor Mahasiswa dari Excel/CSV" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <ImporForm jenis="mahasiswa" kolom="nim, nama, prodi (kode), angkatan, semester, email_kampus, dosen_pa (NIDN), jenis_kelamin (L/P), no_hp" />
          </div>
        </Card>
      )}
      {bolehU && (
        <Card className="mb-5">
          <CardHeader title="Tetapkan Dosen PA Massal" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <p className="mb-3 text-xs text-muted">Centang mahasiswa pada tabel di bawah, pilih dosen, lalu simpan (FR-AK-06).</p>
            <AksiForm id="aksi-massal" action={tetapkanDosenPa} tombol="Tetapkan Dosen PA">
              <Field label="Dosen PA" htmlFor="dosen_pa_massal" className="max-w-sm">
                <select id="dosen_pa_massal" name="dosen_pa_id" required defaultValue="" className={inputClass}>
                  <option value="">Pilih dosen…</option>
                  {dosen.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nama}
                    </option>
                  ))}
                </select>
              </Field>
            </AksiForm>
          </div>
        </Card>
      )}
      <MasterSeksi jenis="mahasiswa" user={user} params={await searchParams} pilihBaris={bolehU ? "mahasiswa_id" : undefined} />
    </>
  );
}

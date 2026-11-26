import type { Metadata } from "next";
import { simpanKonfigurasi } from "@/app/actions/admin";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Konfigurasi Institusi" };

const GRUP: { judul: string; awalan: string[] }[] = [
  { judul: "Identitas Institusi", awalan: ["nama_", "judul_portal", "singkatan_", "logo", "alamat_", "kota_", "kontak_", "deskripsi_", "footer_"] },
  { judul: "Penandatangan Dokumen", awalan: ["pejabat_", "kuitansi_"] },
  { judul: "Akademik", awalan: ["krs_", "sks_"] },
  { judul: "Keamanan & Akun", awalan: ["password_", "login_", "reset_", "sesi_", "unit_layanan"] },
  { judul: "Keuangan", awalan: ["cicilan_", "metode_", "konfirmasi_"] },
  { judul: "Teks Portal", awalan: ["coming_soon", "login_subjudul", "login_tombol", "login_contoh"] },
];

// FR-ADM-04: logo, nama, tanda tangan pejabat, parameter akademik — tanpa mengubah kode.
export default async function KonfigurasiPage() {
  await requireIzin("pengguna", "U");
  const rows = await query<{ kunci: string; nilai: string; keterangan: string | null }>("SELECT kunci, nilai, keterangan FROM pengaturan ORDER BY kunci");
  const dipakai = new Set<string>();
  const grup = GRUP.map((g) => {
    const isi = rows.filter((r) => !dipakai.has(r.kunci) && g.awalan.some((a) => r.kunci.startsWith(a)));
    isi.forEach((r) => dipakai.add(r.kunci));
    return { ...g, isi };
  });
  const lain = rows.filter((r) => !dipakai.has(r.kunci));

  return (
    <>
      <PageHeader boxed title="Konfigurasi Institusi" description="Perubahan langsung berlaku di seluruh portal dan dokumen resmi, serta tercatat di audit log." />
      <AksiForm action={simpanKonfigurasi} tombol="Simpan Konfigurasi">
        {[...grup, { judul: "Lainnya", awalan: [], isi: lain }]
          .filter((g) => g.isi.length)
          .map((g) => (
            <Card key={g.judul} className="mb-4">
              <CardHeader title={g.judul} />
              <div className="grid gap-3 p-4 pt-2 sm:grid-cols-2 sm:p-5 sm:pt-2">
                {g.isi.map((r) => (
                  <Field key={r.kunci} label={r.kunci} htmlFor={`p-${r.kunci}`} bantuan={r.keterangan ?? undefined}>
                    {r.nilai.length > 80 ? (
                      <textarea id={`p-${r.kunci}`} name={`p_${r.kunci}`} rows={3} defaultValue={r.nilai} className={inputClass} />
                    ) : (
                      <input id={`p-${r.kunci}`} name={`p_${r.kunci}`} defaultValue={r.nilai} className={inputClass} />
                    )}
                  </Field>
                ))}
              </div>
            </Card>
          ))}
      </AksiForm>
    </>
  );
}

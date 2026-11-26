import type { Metadata } from "next";
import { simpanAturanSks, simpanSkalaNilai } from "@/app/actions/master";
import { AksiForm, inputClass } from "@/components/staf/form";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { getAturanSks, getSkalaNilai } from "@/lib/akademik";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Skala Nilai & Batas SKS" };

export default async function AturanPage() {
  const user = await requireIzin("master", "R");
  const [skala, aturan, bolehU] = await Promise.all([getSkalaNilai(), getAturanSks(), punyaIzin(user, "master", "U")]);
  // Baris kosong tambahan untuk menambah tingkat baru.
  const barisSkala = [...skala, { huruf: "", bobot: "", min_angka: "", lulus: 1 }];
  const barisSks = [...aturan, { ips_min: "", maks_sks: "" }];
  const sel = `${inputClass} w-24`;
  return (
    <>
      <PageHeader boxed title="Skala Nilai & Batas SKS" description="Konversi nilai angka ke huruf (FR-AK-14) dan batas SKS berdasarkan IPS (BR-SD-03)." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Skala Nilai" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <AksiForm action={simpanSkalaNilai} tombol="Simpan Skala" className={bolehU ? "" : "pointer-events-none opacity-70"}>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-[13px] text-muted">
                    <th scope="col" className="py-1.5">Huruf</th>
                    <th scope="col" className="py-1.5">Bobot</th>
                    <th scope="col" className="py-1.5">Angka ≥</th>
                    <th scope="col" className="py-1.5">Lulus</th>
                  </tr>
                </thead>
                <tbody>
                  {barisSkala.map((s, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-2"><input aria-label={`Huruf baris ${i + 1}`} name="huruf" defaultValue={s.huruf} maxLength={2} className={sel} /></td>
                      <td className="py-1 pr-2"><input aria-label={`Bobot baris ${i + 1}`} name="bobot" defaultValue={s.bobot} type="number" step="0.01" min={0} max={4} className={sel} /></td>
                      <td className="py-1 pr-2"><input aria-label={`Batas bawah baris ${i + 1}`} name="min_angka" defaultValue={s.min_angka} type="number" step="0.01" min={0} max={100} className={sel} /></td>
                      <td className="py-1"><input aria-label={`Lulus baris ${i + 1}`} type="checkbox" name="lulus" value={s.huruf} defaultChecked={Boolean(s.lulus)} className="size-4 accent-brand" disabled={!s.huruf} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted">Kosongkan huruf untuk menghapus baris. Centang &ldquo;Lulus&rdquo; untuk nilai yang dihitung sebagai SKS lulus.</p>
            </AksiForm>
          </div>
        </Card>
        <Card>
          <CardHeader title="Batas SKS per IPS" />
          <div className="p-4 pt-2 sm:p-5 sm:pt-2">
            <AksiForm action={simpanAturanSks} tombol="Simpan Batas SKS" className={bolehU ? "" : "pointer-events-none opacity-70"}>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-[13px] text-muted">
                    <th scope="col" className="py-1.5">IPS semester lalu ≥</th>
                    <th scope="col" className="py-1.5">Maks SKS</th>
                  </tr>
                </thead>
                <tbody>
                  {barisSks.map((a, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-2"><input aria-label={`IPS minimal baris ${i + 1}`} name="ips_min" defaultValue={a.ips_min} type="number" step="0.01" min={0} max={4} className={sel} /></td>
                      <td className="py-1"><input aria-label={`Maks SKS baris ${i + 1}`} name="maks_sks" defaultValue={a.maks_sks} type="number" min={1} max={30} className={sel} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted">Mahasiswa semester 1 mengikuti paket (pengaturan krs_sks_paket_semester1).</p>
            </AksiForm>
          </div>
        </Card>
      </div>
    </>
  );
}

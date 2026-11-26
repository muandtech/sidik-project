import type { Metadata } from "next";
import { simpanIzin } from "@/app/actions/admin";
import { AksiForm } from "@/components/staf/form";
import { Card, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { AKSI, MODUL, punyaIzin, requireIzin } from "@/lib/rbac";
import { LABEL_ROLE, ROLES } from "@/lib/session";

export const metadata: Metadata = { title: "Hak Akses Role" };

// FR-ADM-02 / PRD Bab 10: izin per role × modul × aksi (C/R/U/D/A).
export default async function IzinPage() {
  const user = await requireIzin("pengguna", "R");
  const bolehU = await punyaIzin(user, "pengguna", "U");
  const izin = new Set((await query<{ k: string }>("SELECT CONCAT(role, ':', modul, ':', aksi) AS k FROM izin_role")).map((r) => r.k));
  return (
    <>
      <PageHeader
        boxed
        title="Hak Akses Role"
        description="C = tambah, R = lihat, U = ubah, D = hapus, A = setujui/validasi. Pembatasan data sendiri/bimbingan/kelas ampu diterapkan otomatis."
      />
      <Card className="p-4 sm:p-5">
        <AksiForm action={simpanIzin} tombol="Simpan Hak Akses" className={bolehU ? "" : "pointer-events-none opacity-70"} konfirmasi="Simpan perubahan hak akses? Berlaku langsung untuk semua pengguna.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-[13px]">
              <thead>
                <tr className="bg-canvas">
                  <th scope="col" className="sticky left-0 bg-canvas px-3 py-2.5">Modul</th>
                  {ROLES.map((r) => (
                    <th key={r} scope="col" className="px-2 py-2.5 text-center">{LABEL_ROLE[r]}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {Object.entries(MODUL).map(([m, label]) => (
                  <tr key={m}>
                    <th scope="row" className="sticky left-0 bg-white px-3 py-2 font-medium">{label}</th>
                    {ROLES.map((r) => (
                      <td key={r} className="px-2 py-2">
                        <div className="flex justify-center gap-1">
                          {Object.keys(AKSI).map((a) => (
                            <label key={a} className="flex flex-col items-center text-[10px] text-muted" title={`${LABEL_ROLE[r]} · ${label} · ${AKSI[a as keyof typeof AKSI]}`}>
                              {a}
                              <input
                                type="checkbox"
                                name="izin"
                                value={`${r}:${m}:${a}`}
                                defaultChecked={izin.has(`${r}:${m}:${a}`)}
                                aria-label={`${LABEL_ROLE[r]} ${label} ${AKSI[a as keyof typeof AKSI]}`}
                                className="size-3.5 accent-brand"
                              />
                            </label>
                          ))}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AksiForm>
      </Card>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { resetPasswordPengguna, tambahPengguna, ubahPengguna, ubahStatusPengguna } from "@/app/actions/admin";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { punyaIzin, requireIzin } from "@/lib/rbac";
import { LABEL_ROLE, ROLES, type Role } from "@/lib/session";

export const metadata: Metadata = { title: "Pengguna" };

type Baris = {
  id: number;
  username: string;
  email: string;
  nama: string | null;
  tampil: string;
  role: Role;
  tambahan: string | null;
  status: "aktif" | "nonaktif";
  last_login: string | null;
  terkunci: number;
};

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

// SD-S2-01: pengguna, multi-role, nonaktifkan, reset password.
export default async function PenggunaPage({ searchParams }: PageProps<"/staf/pengguna">) {
  const user = await requireIzin("pengguna", "R");
  const params = await searchParams;
  const [bolehC, bolehU] = await Promise.all([punyaIzin(user, "pengguna", "C"), punyaIzin(user, "pengguna", "U")]);
  const q = satu(params.q).trim();
  const role = (ROLES as readonly string[]).includes(satu(params.role)) ? satu(params.role) : "";
  const syarat: string[] = [];
  const nilai: unknown[] = [];
  if (q) {
    syarat.push("(u.username LIKE ? OR u.email LIKE ? OR COALESCE(m.nama, d.nama, u.nama) LIKE ?)");
    nilai.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (role) {
    syarat.push("(u.role = ? OR EXISTS (SELECT 1 FROM user_role ur WHERE ur.user_id = u.id AND ur.role = ?))");
    nilai.push(role, role);
  }
  const daftar = await query<Baris>(
    `SELECT u.id, u.username, u.email, u.nama, COALESCE(m.nama, d.nama, u.nama, u.username) AS tampil, u.role, u.status, u.last_login,
            (SELECT GROUP_CONCAT(role) FROM user_role ur WHERE ur.user_id = u.id) AS tambahan, u.terkunci_sampai > NOW() AS terkunci
       FROM users u LEFT JOIN mahasiswa m ON m.user_id = u.id LEFT JOIN dosen d ON d.user_id = u.id
      ${syarat.length ? `WHERE ${syarat.join(" AND ")}` : ""}
      ORDER BY FIELD(u.role, 'superadmin','pimpinan','baak','keuangan','kaprodi','dosen','mahasiswa'), tampil LIMIT 300`,
    nilai,
  );
  const editId = Number(satu(params.edit)) || 0;
  const edit = editId && bolehU ? daftar.find((d) => d.id === editId) ?? (await queryOne<Baris>("SELECT u.*, u.username AS tampil, (SELECT GROUP_CONCAT(role) FROM user_role WHERE user_id = u.id) AS tambahan, 0 AS terkunci FROM users u WHERE u.id = ?", [editId])) : null;
  const rolesEdit = new Set(edit ? [edit.role, ...(edit.tambahan ?? "").split(",").filter(Boolean)] : []);

  return (
    <>
      <PageHeader boxed title="Pengguna" description="Kelola akun dan role. Satu pengguna dapat memiliki beberapa role dan berpindah role aktif." />
      {bolehC && (
        <Card className="mb-5">
          <details className="p-4 sm:p-5">
            <summary className="cursor-pointer text-sm font-semibold text-brand">+ Tambah Akun Staf</summary>
            <AksiForm action={tambahPengguna} tombol="Buat Akun" className="mt-3" resetSukses>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Username" htmlFor="u-username">
                  <input id="u-username" name="username" required maxLength={50} className={inputClass} />
                </Field>
                <Field label="Email" htmlFor="u-email">
                  <input id="u-email" name="email" type="email" required maxLength={120} className={inputClass} />
                </Field>
                <Field label="Nama tampilan" htmlFor="u-nama">
                  <input id="u-nama" name="nama" required maxLength={120} className={inputClass} />
                </Field>
                <Field label="Role utama" htmlFor="u-role">
                  <select id="u-role" name="role" className={inputClass}>
                    {(["baak", "keuangan", "pimpinan", "superadmin"] as Role[]).map((r) => (
                      <option key={r} value={r}>{LABEL_ROLE[r]}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="text-xs text-muted">Password sementara acak ditampilkan setelah akun dibuat. Akun mahasiswa & dosen dibuat dari Master Data.</p>
            </AksiForm>
          </details>
        </Card>
      )}

      {edit && (
        <Card className="mb-5" >
          <CardHeader title={`Ubah ${edit.tampil} (${edit.username})`} />
          <div className="space-y-4 p-4 pt-2 sm:p-5 sm:pt-2" id="form-pengguna">
            <AksiForm action={ubahPengguna} tombol="Simpan">
              <input type="hidden" name="id" value={edit.id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Nama tampilan (akun staf)" htmlFor="e-nama">
                  <input id="e-nama" name="nama" maxLength={120} defaultValue={edit.nama ?? ""} className={inputClass} />
                </Field>
                <Field label="Email" htmlFor="e-email">
                  <input id="e-email" name="email" type="email" required defaultValue={edit.email} className={inputClass} />
                </Field>
                <Field label="Role utama (saat login)" htmlFor="e-role">
                  <select id="e-role" name="role" defaultValue={edit.role} className={inputClass}>
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{LABEL_ROLE[r]}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted">Role tambahan</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {ROLES.filter((r) => r !== "mahasiswa").map((r) => (
                    <label key={r} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="roles" value={r} defaultChecked={rolesEdit.has(r)} className="size-4 accent-brand" />
                      {LABEL_ROLE[r]}
                    </label>
                  ))}
                </div>
              </fieldset>
            </AksiForm>
            <div className="flex flex-wrap gap-4 border-t border-line pt-4">
              <AksiForm action={resetPasswordPengguna} tombol="Reset Password" varian="biasa" konfirmasi="Reset password pengguna ini? Session lamanya akan diakhiri.">
                <input type="hidden" name="id" value={edit.id} />
              </AksiForm>
              <AksiForm
                action={ubahStatusPengguna}
                tombol={edit.status === "aktif" ? "Nonaktifkan Akun" : "Aktifkan Akun"}
                varian={edit.status === "aktif" ? "bahaya" : "utama"}
                konfirmasi={edit.status === "aktif" ? "Nonaktifkan akun? Akses SIDIK dan E-Learning langsung dicabut." : undefined}
              >
                <input type="hidden" name="id" value={edit.id} />
                <input type="hidden" name="aktif" value={edit.status === "aktif" ? "0" : "1"} />
              </AksiForm>
            </div>
            <Link href="?" className="inline-block text-xs font-semibold text-muted hover:underline">Tutup</Link>
          </div>
        </Card>
      )}

      <Card>
        <form method="get" className="grid gap-3 border-b border-line p-4 sm:grid-cols-[2fr_1fr_auto] sm:p-5">
          <Field label="Cari" htmlFor="f-q">
            <input id="f-q" name="q" defaultValue={q} placeholder="Username, email, atau nama" className={inputClass} />
          </Field>
          <Field label="Role" htmlFor="f-role">
            <select id="f-role" name="role" defaultValue={role} className={inputClass}>
              <option value="">Semua role</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>{LABEL_ROLE[r]}</option>
              ))}
            </select>
          </Field>
          <div className="flex items-end">
            <button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Terapkan</button>
          </div>
        </form>
        <div className="p-4 sm:p-5">
          {daftar.length === 0 ? (
            <EmptyState>Tidak ada pengguna.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr className="bg-canvas text-[13px] font-semibold">
                    <th scope="col" className="px-3 py-2.5">Pengguna</th>
                    <th scope="col" className="px-3 py-2.5">Role</th>
                    <th scope="col" className="px-3 py-2.5">Login Terakhir</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    {bolehU && <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {daftar.map((u) => (
                    <tr key={u.id} className={u.status === "nonaktif" ? "text-muted" : ""}>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{u.tampil}</span>
                        <span className="block text-xs text-muted">{u.username} · {u.email}</span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        <span className="font-semibold">{LABEL_ROLE[u.role]}</span>
                        {u.tambahan && <span className="block text-muted">+ {u.tambahan.split(",").map((r) => LABEL_ROLE[r as Role]).join(", ")}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-xs">{formatTanggal(u.last_login, true)}</td>
                      <td className="px-3 py-2.5 text-[11px] font-bold uppercase">
                        <span className={u.status === "aktif" ? "text-success" : "text-danger"}>{u.status}</span>
                        {Boolean(u.terkunci) && <span className="block text-amber-700">terkunci sementara</span>}
                      </td>
                      {bolehU && (
                        <td className="px-3 py-2.5 text-right">
                          <Link href={`?edit=${u.id}#form-pengguna`} className="text-[13px] font-semibold text-brand hover:underline">Kelola</Link>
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

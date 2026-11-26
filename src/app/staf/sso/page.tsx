import type { Metadata } from "next";
import Link from "next/link";
import { simpanClientSso, ubahStatusClientSso } from "@/app/actions/admin";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { urlAplikasi } from "@/lib/email";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Client SSO" };

type Client = {
  id: number;
  client_id: string;
  nama: string;
  redirect_uris: string;
  post_logout_uris: string | null;
  backchannel_logout_uri: string | null;
  webhook_url: string | null;
  service_scope: string | null;
  confidential: number;
  aktif: number;
  token_aktif: number;
};

const SCOPE = { "kelas:read": "Baca kelas & jadwal", "peserta:read": "Baca peserta kelas", "nilai:write": "Kirim nilai akhir", "presensi:write": "Kirim rekap presensi" };

// FR-SSO-02: superadmin mendaftarkan client (E-Learning) beserta redirect URI dan scope.
export default async function SsoPage({ searchParams }: PageProps<"/staf/sso">) {
  const user = await requireIzin("pengguna", "R");
  const params = await searchParams;
  const bolehU = await punyaIzin(user, "pengguna", "U");
  const daftar = await query<Client>(
    `SELECT c.*, c.secret_hash IS NOT NULL AS confidential,
            (SELECT COUNT(*) FROM oauth_token t WHERE t.client_id = c.client_id AND t.dicabut_at IS NULL AND t.expires_at > NOW()) AS token_aktif
       FROM oauth_client c ORDER BY c.nama`,
  );
  const edit = daftar.find((c) => c.id === Number(params.edit)) ?? null;
  const scopeEdit = new Set((edit?.service_scope ?? "").split(" "));

  return (
    <>
      <PageHeader boxed title="Client SSO & Integrasi" description="Aplikasi yang login memakai akun SIDIK (OIDC) dan memanggil Integration API." />
      <Card className="mb-5 p-4 text-[13px] sm:p-5">
        <p className="font-semibold">Endpoint Identity Provider</p>
        <ul className="mt-1 space-y-0.5 font-mono text-xs break-all text-gray-600">
          <li>Discovery: {urlAplikasi("/.well-known/openid-configuration")}</li>
          <li>Integration API: {urlAplikasi("/api/integrasi/v1")} (dokumentasi: {urlAplikasi("/api/integrasi/v1/openapi.json")})</li>
        </ul>
      </Card>
      {bolehU && (
        <Card className="mb-5">
          <details open={Boolean(edit)} id="form-client" className="p-4 sm:p-5">
            <summary className="cursor-pointer text-sm font-semibold text-brand">{edit ? `Ubah ${edit.nama}` : "+ Daftarkan Client"}</summary>
            <AksiForm action={simpanClientSso} tombol={edit ? "Simpan" : "Daftarkan"} className="mt-3" resetSukses={!edit}>
              {edit && <input type="hidden" name="id" value={edit.id} />}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Client ID" htmlFor="c-id">
                  <input id="c-id" name="client_id" required pattern="[a-z0-9\-]{3,60}" defaultValue={edit?.client_id ?? "elearning"} className={inputClass} />
                </Field>
                <Field label="Nama aplikasi" htmlFor="c-nama">
                  <input id="c-nama" name="nama" required defaultValue={edit?.nama ?? "E-Learning IAI Sukabumi"} className={inputClass} />
                </Field>
                <Field label="Redirect URI (satu per baris)" htmlFor="c-redirect" bantuan="Harus cocok persis dengan yang dikirim aplikasi.">
                  <textarea id="c-redirect" name="redirect_uris" required rows={2} defaultValue={edit?.redirect_uris} className={inputClass} />
                </Field>
                <Field label="Post-logout redirect URI (opsional)" htmlFor="c-postlogout">
                  <textarea id="c-postlogout" name="post_logout_uris" rows={2} defaultValue={edit?.post_logout_uris ?? ""} className={inputClass} />
                </Field>
                <Field label="Back-channel logout URI (opsional)" htmlFor="c-bc" bantuan="Dipanggil saat pengguna logout di SIDIK (single logout).">
                  <input id="c-bc" name="backchannel_logout_uri" defaultValue={edit?.backchannel_logout_uri ?? ""} className={inputClass} />
                </Field>
                <Field label="Webhook URL (opsional)" htmlFor="c-webhook" bantuan="Menerima event kelas.dipublikasi, krs.disetujui, dll.">
                  <input id="c-webhook" name="webhook_url" defaultValue={edit?.webhook_url ?? ""} className={inputClass} />
                </Field>
              </div>
              <fieldset>
                <legend className="mb-1 text-xs font-medium text-muted">Scope Integration API (client_credentials)</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {Object.entries(SCOPE).map(([v, l]) => (
                    <label key={v} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="service_scope" value={v} defaultChecked={edit ? scopeEdit.has(v) : true} className="size-4 accent-brand" />
                      <span className="font-mono text-xs">{v}</span> <span className="text-muted">{l}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap gap-5 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="confidential" value="1" defaultChecked={edit ? Boolean(edit.confidential) : true} className="size-4 accent-brand" />
                  Client confidential (memiliki secret)
                </label>
                {edit?.confidential ? (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="ganti_secret" value="1" className="size-4 accent-brand" /> Buat ulang secret
                  </label>
                ) : null}
              </div>
            </AksiForm>
            {edit && <Link href="?" className="mt-2 inline-block text-xs font-semibold text-muted hover:underline">Batal</Link>}
          </details>
        </Card>
      )}
      <Card>
        <CardHeader title={`${daftar.length} Client`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {daftar.length === 0 ? (
            <EmptyState>Belum ada client. Daftarkan E-Learning agar pengguna dapat login dengan akun SIDIK.</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {daftar.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {c.nama} <span className="font-mono text-xs text-muted">({c.client_id})</span>
                    </p>
                    <p className="text-xs break-all text-muted">{c.redirect_uris.split("\n").join(" · ")}</p>
                    <p className="text-xs text-muted">
                      {c.confidential ? "Confidential" : "Publik (PKCE)"} · scope API: {c.service_scope ?? "-"} · {c.token_aktif} token aktif
                    </p>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className={`text-[11px] font-bold uppercase ${c.aktif ? "text-success" : "text-danger"}`}>{c.aktif ? "Aktif" : "Nonaktif"}</span>
                    {bolehU && (
                      <>
                        <Link href={`?edit=${c.id}#form-client`} className="text-[13px] font-semibold text-brand hover:underline">Ubah</Link>
                        <AksiForm action={ubahStatusClientSso} tombol={c.aktif ? "Nonaktifkan" : "Aktifkan"} varian={c.aktif ? "bahaya" : "biasa"} className="[&_button]:px-2 [&_button]:py-0.5 [&_button]:text-xs">
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="aktif" value={c.aktif ? "0" : "1"} />
                        </AksiForm>
                      </>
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

import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { ajukanPerubahanData, ubahKontak } from "@/app/actions/profil";
import { KOLOM_IDENTITAS } from "@/lib/profil";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { ButtonLink, Card, CardHeader, PageHeader } from "@/components/ui";
import { query, queryOne } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Ubah Data" };

const STATUS = { diajukan: "text-amber-700", disetujui: "text-success", ditolak: "text-danger" } as const;

// FR-POR-11: kontak & foto diubah langsung; data identitas lewat pengajuan ke BAAK.
export default async function UbahDataPage() {
  const user = await requireIzin("profil", "U");
  const [m, riwayat] = await Promise.all([
    queryOne<Record<string, string | null>>(
      `SELECT no_hp, alamat_domisili, ${Object.keys(KOLOM_IDENTITAS).join(", ")}, DATE_FORMAT(tanggal_lahir, '%Y-%m-%d') AS tanggal_lahir FROM mahasiswa WHERE id = ?`,
      [user.mahasiswaId ?? 0],
    ),
    query<{ id: number; data_baru: string; status: keyof typeof STATUS; catatan: string | null; created_at: string }>(
      "SELECT id, data_baru, status, catatan, created_at FROM pengajuan_perubahan_data WHERE mahasiswa_id = ? ORDER BY id DESC LIMIT 10",
      [user.mahasiswaId ?? 0],
    ),
  ]);
  return (
    <>
      <PageHeader boxed title="Ubah Data Pribadi" actions={<ButtonLink href="/biodata" variant="plain"><ArrowLeft className="size-4" aria-hidden /> Biodata</ButtonLink>} />
      <Card className="mb-5">
        <CardHeader title="Kontak & Foto" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <AksiForm action={ubahKontak} tombol="Simpan">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="No. HP / WhatsApp" htmlFor="uk-hp"><input id="uk-hp" name="no_hp" defaultValue={m?.no_hp ?? ""} maxLength={20} className={inputClass} /></Field>
              <Field label="Foto profil (JPG/PNG, maks 1 MB)" htmlFor="uk-foto"><input id="uk-foto" type="file" name="foto" accept="image/jpeg,image/png" className="text-sm" /></Field>
              <Field label="Alamat domisili" htmlFor="uk-dom" className="sm:col-span-2"><input id="uk-dom" name="alamat_domisili" defaultValue={m?.alamat_domisili ?? ""} maxLength={255} className={inputClass} /></Field>
            </div>
          </AksiForm>
        </div>
      </Card>
      <Card className="mb-5">
        <CardHeader title="Ajukan Perubahan Data Identitas" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <p className="mb-3 text-xs text-muted">Ubah hanya kolom yang salah. Perubahan berlaku setelah diverifikasi BAAK.</p>
          <AksiForm action={ajukanPerubahanData} tombol="Ajukan ke BAAK">
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(KOLOM_IDENTITAS).map(([k, l]) => (
                <Field key={k} label={l} htmlFor={`ud-${k}`}>
                  <input id={`ud-${k}`} name={k} type={k === "tanggal_lahir" ? "date" : "text"} defaultValue={m?.[k] ?? ""} maxLength={255} className={inputClass} />
                </Field>
              ))}
              <Field label="Alasan perubahan" htmlFor="ud-alasan"><input id="ud-alasan" name="alasan" required minLength={10} maxLength={255} className={inputClass} /></Field>
              <Field label="Dokumen pendukung (KTP/akta, JPG/PNG/PDF)" htmlFor="ud-dok"><input id="ud-dok" type="file" name="dokumen" accept="image/jpeg,image/png,application/pdf" className="text-sm" /></Field>
            </div>
          </AksiForm>
          {riwayat.length > 0 && (
            <ul className="mt-5 divide-y divide-line border-t border-line text-sm">
              {riwayat.map((r) => (
                <li key={r.id} className="py-2">
                  <span className={`text-[11px] font-bold uppercase ${STATUS[r.status]}`}>{r.status}</span>{" "}
                  {Object.keys(JSON.parse(r.data_baru)).map((k) => KOLOM_IDENTITAS[k as keyof typeof KOLOM_IDENTITAS] ?? k).join(", ")}
                  <span className="text-xs text-muted"> · {formatTanggal(r.created_at, true)}{r.catatan && ` · ${r.catatan}`}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

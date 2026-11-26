import type { Metadata } from "next";
import { simpanKonfigurasi, sinkronUlang } from "@/app/actions/admin";
import { AksiForm, Field, inputClass } from "@/components/form";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Administrasi" };

// FR-EL-21/22/24: log sinkronisasi + sinkron ulang, konfigurasi, audit log.
export default async function AdminPage() {
  await requireUser("admin");
  const [log, pengaturan, audit, ringkas] = await Promise.all([
    query<{ id: number; tipe: string; ref: string | null; status: string; pesan: string | null; created_at: string }>("SELECT * FROM sync_log ORDER BY id DESC LIMIT 50"),
    query<{ kunci: string; nilai: string; keterangan: string | null }>("SELECT * FROM pengaturan ORDER BY kunci"),
    query<{ id: number; aksi: string; keterangan: string | null; nama: string | null; created_at: string }>(
      "SELECT a.id, a.aksi, a.keterangan, u.nama, a.created_at FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 50",
    ),
    query<{ kelas: number; peserta: number; pengguna: number }>(
      "SELECT (SELECT COUNT(*) FROM courses WHERE status = 'aktif') AS kelas, (SELECT COUNT(*) FROM enrollment WHERE status = 'aktif') AS peserta, (SELECT COUNT(*) FROM users) AS pengguna",
    ),
  ]);
  const r = ringkas[0];
  return (
    <>
      <PageHeader boxed title="Administrasi E-Learning" description={`${r.kelas} kelas aktif · ${r.peserta} keikutsertaan · ${r.pengguna} pengguna tersinkron dari SSO`} />
      <Card className="mb-5">
        <CardHeader title="Log Sinkronisasi" action={
          <span className="flex gap-2">
            <AksiForm action={sinkronUlang} tombol="Sinkron Kelas" varian="biasa"><input type="hidden" name="jenis" value="kelas" /></AksiForm>
            <AksiForm action={sinkronUlang} tombol="Sinkron Peserta" varian="biasa"><input type="hidden" name="jenis" value="peserta" /></AksiForm>
          </span>
        } />
        <ul className="max-h-96 divide-y divide-line overflow-y-auto px-4 pb-3 text-sm sm:px-5">
          {log.length === 0 && <li className="py-2 text-muted">Belum ada sinkronisasi.</li>}
          {log.map((l) => (
            <li key={l.id} className="py-2">
              <span className={`text-[11px] font-bold uppercase ${l.status === "sukses" ? "text-success" : "text-danger"}`}>{l.status}</span> <span className="font-semibold">{l.tipe}</span> {l.ref && <span className="text-muted">· {l.ref}</span>}
              <span className="block text-xs text-muted">{l.pesan} · {formatTanggal(l.created_at, true)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="mb-5">
        <CardHeader title="Konfigurasi" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <AksiForm action={simpanKonfigurasi} tombol="Simpan Konfigurasi">
            <div className="grid gap-3 sm:grid-cols-2">
              {pengaturan.map((p) => <Field key={p.kunci} label={p.kunci} htmlFor={`c-${p.kunci}`} bantuan={p.keterangan ?? undefined}><input id={`c-${p.kunci}`} name={`p_${p.kunci}`} defaultValue={p.nilai} className={inputClass} /></Field>)}
            </div>
          </AksiForm>
        </div>
      </Card>
      <Card>
        <CardHeader title="Audit Log (nilai & pengaturan kuis)" />
        <ul className="divide-y divide-line px-4 pb-3 text-sm sm:px-5">
          {audit.map((a) => <li key={a.id} className="py-2"><span className="font-mono text-xs font-semibold text-campus">{a.aksi}</span> {a.keterangan} <span className="text-xs text-muted">· {a.nama ?? "sistem"} · {formatTanggal(a.created_at, true)}</span></li>)}
        </ul>
      </Card>
    </>
  );
}

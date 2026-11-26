import type { Metadata } from "next";
import Link from "next/link";
import { Field, inputClass } from "@/components/staf/form";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Audit Log" };

function satu(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

const PER_HALAMAN = 50;

// FR-ADM-03 / SD-S2-13: pelaku, aksi, data sebelum/sesudah, IP, waktu; dapat difilter; tidak dapat diubah dari antarmuka.
export default async function AuditPage({ searchParams }: PageProps<"/staf/audit">) {
  await requireIzin("pengguna", "R");
  const params = await searchParams;
  const aksi = satu(params.aksi).trim();
  const q = satu(params.q).trim();
  const dari = /^\d{4}-\d{2}-\d{2}$/.test(satu(params.dari)) ? satu(params.dari) : "";
  const sampai = /^\d{4}-\d{2}-\d{2}$/.test(satu(params.sampai)) ? satu(params.sampai) : "";
  const hal = Math.max(1, Number(satu(params.hal)) || 1);
  const syarat: string[] = [];
  const nilai: unknown[] = [];
  if (aksi) {
    syarat.push("a.aksi LIKE ?");
    nilai.push(`${aksi}%`);
  }
  if (q) {
    syarat.push("(a.keterangan LIKE ? OR u.username LIKE ? OR u.nama LIKE ? OR a.ip_address LIKE ?)");
    nilai.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (dari) {
    syarat.push("a.created_at >= ?");
    nilai.push(dari);
  }
  if (sampai) {
    syarat.push("a.created_at < ? + INTERVAL 1 DAY");
    nilai.push(sampai);
  }
  const where = syarat.length ? `WHERE ${syarat.join(" AND ")}` : "";
  const [log, jenis] = await Promise.all([
    query<{ id: number; aksi: string; keterangan: string | null; data_lama: string | null; data_baru: string | null; ip_address: string | null; oleh: string | null; created_at: string }>(
      `SELECT a.id, a.aksi, a.keterangan, a.data_lama, a.data_baru, a.ip_address, COALESCE(u.nama, u.username) AS oleh, a.created_at
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${where}
        ORDER BY a.id DESC LIMIT ? OFFSET ?`,
      [...nilai, PER_HALAMAN + 1, (hal - 1) * PER_HALAMAN],
    ),
    query<{ awalan: string }>("SELECT DISTINCT SUBSTRING_INDEX(aksi, '_', 1) AS awalan FROM audit_log ORDER BY awalan"),
  ]);
  const adaBerikut = log.length > PER_HALAMAN;
  const qs = (h: number) => `?${new URLSearchParams({ ...(aksi ? { aksi } : {}), ...(q ? { q } : {}), ...(dari ? { dari } : {}), ...(sampai ? { sampai } : {}), hal: String(h) })}`;

  return (
    <>
      <PageHeader boxed title="Audit Log" description="Catatan aktivitas penting; hanya dapat dibaca." />
      <Card>
        <form method="get" className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_2fr_1fr_1fr_auto]">
          <Field label="Jenis aksi" htmlFor="f-aksi">
            <select id="f-aksi" name="aksi" defaultValue={aksi} className={inputClass}>
              <option value="">Semua</option>
              {jenis.map((j) => (
                <option key={j.awalan} value={j.awalan}>{j.awalan}</option>
              ))}
            </select>
          </Field>
          <Field label="Cari" htmlFor="f-q">
            <input id="f-q" name="q" defaultValue={q} placeholder="Keterangan, pengguna, IP" className={inputClass} />
          </Field>
          <Field label="Dari" htmlFor="f-dari">
            <input id="f-dari" name="dari" type="date" defaultValue={dari} className={inputClass} />
          </Field>
          <Field label="Sampai" htmlFor="f-sampai">
            <input id="f-sampai" name="sampai" type="date" defaultValue={sampai} className={inputClass} />
          </Field>
          <div className="flex items-end">
            <button type="submit" className="rounded-md border border-brand bg-brand px-4 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark">Terapkan</button>
          </div>
        </form>
        <div className="p-4 sm:p-5">
          {log.length === 0 ? (
            <EmptyState>Tidak ada catatan.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {log.slice(0, PER_HALAMAN).map((a) => (
                <li key={a.id} className="py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span>
                      <span className="font-mono text-[12px] font-semibold text-brand">{a.aksi}</span>
                      {a.keterangan && <span className="ml-2">{a.keterangan}</span>}
                    </span>
                    <span className="text-xs text-muted">
                      {a.oleh ?? "-"} · {a.ip_address ?? "-"} · {formatTanggal(a.created_at, true)}
                    </span>
                  </div>
                  {(a.data_lama || a.data_baru) && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-semibold text-muted">Data sebelum / sesudah</summary>
                      <div className="mt-1 grid gap-2 sm:grid-cols-2">
                        <pre className="max-h-48 overflow-auto rounded bg-canvas p-2 text-[11px] whitespace-pre-wrap">{a.data_lama ?? "-"}</pre>
                        <pre className="max-h-48 overflow-auto rounded bg-canvas p-2 text-[11px] whitespace-pre-wrap">{a.data_baru ?? "-"}</pre>
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
          <nav aria-label="Halaman" className="mt-4 flex justify-between text-[13px] font-semibold">
            {hal > 1 ? <Link href={qs(hal - 1)} className="text-brand hover:underline">← Sebelumnya</Link> : <span />}
            {adaBerikut && <Link href={qs(hal + 1)} className="text-brand hover:underline">Berikutnya →</Link>}
          </nav>
        </div>
      </Card>
    </>
  );
}

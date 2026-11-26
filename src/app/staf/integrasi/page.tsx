import type { Metadata } from "next";
import { ulangiEvent } from "@/app/actions/admin";
import { AksiForm } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatTanggal } from "@/lib/format";
import { punyaIzin, requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Log Integrasi" };

const WARNA = { menunggu: "text-amber-700", terkirim: "text-success", gagal: "text-danger", diterima: "text-success", ditolak: "text-danger" } as const;

// FR-API-06: log integrasi dan antrean ulang webhook yang gagal.
export default async function IntegrasiPage() {
  const user = await requireIzin("pengguna", "R");
  const bolehU = await punyaIzin(user, "pengguna", "U");
  const [event, batch, ringkas] = await Promise.all([
    query<{ id: number; tipe: string; payload: string; status: keyof typeof WARNA; percobaan: number; pesan_error: string | null; created_at: string; terkirim_at: string | null }>(
      "SELECT id, tipe, payload, status, percobaan, pesan_error, created_at, terkirim_at FROM integration_event ORDER BY id DESC LIMIT 100",
    ),
    query<{ id: number; client_id: string; kelas: string | null; status: keyof typeof WARNA; jumlah: number; respons: string; created_at: string }>(
      `SELECT b.id, b.client_id, CONCAT(mk.kode, ' ', kl.nama) AS kelas, b.status, b.jumlah, b.respons, b.created_at
         FROM nilai_batch b LEFT JOIN kelas kl ON kl.id = b.kelas_id LEFT JOIN mata_kuliah mk ON mk.id = kl.mk_id ORDER BY b.id DESC LIMIT 50`,
    ),
    query<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM integration_event GROUP BY status"),
  ]);
  const jml = (s: string) => Number(ringkas.find((r) => r.status === s)?.n ?? 0);

  return (
    <>
      <PageHeader boxed title="Log Integrasi E-Learning" description="Webhook keluar (event) dan batch nilai masuk dari E-Learning." />
      <section className="mb-5 grid grid-cols-3 gap-3">
        {(["menunggu", "terkirim", "gagal"] as const).map((s) => (
          <div key={s} className="rounded-xl border border-line bg-white px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-gray-600 uppercase">Event {s}</p>
            <p className={`mt-1 text-2xl font-bold ${WARNA[s]}`}>{jml(s)}</p>
          </div>
        ))}
      </section>
      <Card className="mb-5">
        <CardHeader
          title="Event Webhook"
          action={
            bolehU && jml("gagal") > 0 ? (
              <AksiForm action={ulangiEvent} tombol="Antrekan ulang yang gagal" varian="biasa">
                {null}
              </AksiForm>
            ) : undefined
          }
        />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {event.length === 0 ? (
            <EmptyState>Belum ada event.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {event.map((e) => (
                <li key={e.id} className="py-2">
                  <div className="flex flex-wrap justify-between gap-x-3">
                    <span>
                      <span className="font-mono text-xs font-semibold">#{e.id} {e.tipe}</span>{" "}
                      <span className={`text-[11px] font-bold uppercase ${WARNA[e.status]}`}>{e.status}</span>
                      <span className="text-xs text-muted"> · {e.percobaan}× percobaan</span>
                    </span>
                    <span className="text-xs text-muted">{formatTanggal(e.created_at, true)}</span>
                  </div>
                  <p className="font-mono text-[11px] break-all text-muted">{e.payload}</p>
                  {e.pesan_error && <p className="text-xs text-danger">{e.pesan_error}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader title="Batch Nilai dari E-Learning" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {batch.length === 0 ? (
            <EmptyState>Belum ada batch nilai.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {batch.map((b) => (
                <li key={b.id} className="py-2">
                  <span className="font-semibold">{b.kelas ?? "-"}</span>{" "}
                  <span className={`text-[11px] font-bold uppercase ${WARNA[b.status]}`}>{b.status}</span>{" "}
                  <span className="text-xs text-muted">· {b.jumlah} nilai · {b.client_id} · {formatTanggal(b.created_at, true)}</span>
                  {b.status === "ditolak" && <p className="font-mono text-[11px] break-all text-danger">{b.respons}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}

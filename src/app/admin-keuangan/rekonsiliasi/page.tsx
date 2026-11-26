import type { Metadata } from "next";
import { prosesSelisih, unggahSettlement } from "@/app/actions/rekonsiliasi";
import { AksiForm, Field, inputClass } from "@/components/staf/form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { query } from "@/lib/db";
import { formatRupiah, formatTanggal } from "@/lib/format";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Rekonsiliasi" };

const JENIS = {
  tidak_tercatat: "Dibayar di gateway, sistem belum lunas",
  tidak_ada_di_settlement: "Lunas di sistem, tidak ada di settlement",
  nominal_beda: "Nominal berbeda",
  order_tidak_dikenal: "Order tidak dikenal sistem",
} as const;

// FR-KEU-13 / SD-S4-10: pencocokan transaksi sistem dengan laporan settlement; selisih ditindaklanjuti.
export default async function RekonsiliasiPage() {
  await requireIzin("tagihan", "R");
  const [selisih, riwayat, callback] = await Promise.all([
    query<{ id: number; order_id: string; jenis: keyof typeof JENIS; jumlah_settlement: string | null; jumlah_sistem: string | null; created_at: string }>(
      "SELECT id, order_id, jenis, jumlah_settlement, jumlah_sistem, created_at FROM rekonsiliasi_selisih WHERE status = 'terbuka' ORDER BY id DESC",
    ),
    query<{ id: number; nama_berkas: string; jumlah_baris: number; cocok: number; selisih: number; total_settlement: string; created_at: string; oleh: string | null }>(
      `SELECT r.*, COALESCE(u.nama, u.username) AS oleh FROM rekonsiliasi r LEFT JOIN users u ON u.id = r.dibuat_oleh ORDER BY r.id DESC LIMIT 20`,
    ),
    query<{ id: number; provider: string; order_id: string | null; signature_valid: number; hasil: string; diterima_at: string }>(
      "SELECT id, provider, order_id, signature_valid, hasil, diterima_at FROM callback_log ORDER BY id DESC LIMIT 30",
    ),
  ]);
  return (
    <>
      <PageHeader boxed title="Rekonsiliasi Pembayaran" description="Cocokkan laporan settlement gateway/bank dengan transaksi SIDIK. Pembayaran tanpa callback juga dicek otomatis oleh job terjadwal." />
      <Card className="mb-5">
        <CardHeader title="Unggah Laporan Settlement" />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          <AksiForm action={unggahSettlement} tombol="Cocokkan" resetSukses>
            <Field label="Berkas CSV (kolom: order_id, amount, status)" htmlFor="rk-berkas">
              <input id="rk-berkas" type="file" name="berkas" accept=".csv,text/csv" required className="text-sm" />
            </Field>
          </AksiForm>
        </div>
      </Card>
      <Card className="mb-5">
        <CardHeader title={`Selisih Terbuka (${selisih.length})`} />
        <div className="p-4 pt-2 sm:p-5 sm:pt-2">
          {selisih.length === 0 ? (
            <EmptyState>Tidak ada selisih yang perlu ditindaklanjuti.</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {selisih.map((s) => (
                <li key={s.id} className="grid gap-2 py-3 md:grid-cols-[1fr_320px]">
                  <div>
                    <p className="font-mono text-xs font-semibold">{s.order_id}</p>
                    <p className="text-danger">{JENIS[s.jenis]}</p>
                    <p className="text-xs text-muted">
                      Settlement {s.jumlah_settlement ? formatRupiah(s.jumlah_settlement) : "-"} · sistem {s.jumlah_sistem ? formatRupiah(s.jumlah_sistem) : "-"} · {formatTanggal(s.created_at, true)}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {s.jenis === "tidak_tercatat" && (
                      <AksiForm action={prosesSelisih} tombol="Proses Lunas" konfirmasi="Pastikan dana sudah diterima. Proses tagihan menjadi lunas?">
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="aksi" value="lunaskan" />
                      </AksiForm>
                    )}
                    <AksiForm action={prosesSelisih} tombol="Tandai Selesai" varian="biasa">
                      <input type="hidden" name="id" value={s.id} />
                      <input aria-label="Catatan tindak lanjut" name="catatan" required minLength={5} placeholder="Catatan tindak lanjut" className={inputClass} />
                    </AksiForm>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Riwayat Rekonsiliasi" />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {riwayat.length === 0 && <li className="py-2 text-muted">Belum ada.</li>}
            {riwayat.map((r) => (
              <li key={r.id} className="py-2">
                <span className="font-medium">{r.nama_berkas}</span>
                <span className="block text-xs text-muted">
                  {r.jumlah_baris} transaksi · {r.cocok} cocok · {r.selisih} selisih · {formatRupiah(r.total_settlement)} · {r.oleh ?? "-"} · {formatTanggal(r.created_at, true)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Log Callback Terbaru" />
          <ul className="divide-y divide-line p-4 pt-2 text-sm sm:p-5 sm:pt-2">
            {callback.length === 0 && <li className="py-2 text-muted">Belum ada callback.</li>}
            {callback.map((c) => (
              <li key={c.id} className="py-2">
                <span className="font-mono text-xs">{c.order_id ?? "-"}</span>{" "}
                <span className={`text-[11px] font-bold uppercase ${c.signature_valid ? "text-success" : "text-danger"}`}>{c.signature_valid ? "signature ok" : "signature salah"}</span>
                <span className="block text-xs text-muted">{c.provider} · {c.hasil} · {formatTanggal(c.diterima_at, true)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

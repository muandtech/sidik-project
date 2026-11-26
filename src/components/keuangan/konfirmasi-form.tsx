"use client";

import { useActionState, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { kirimKonfirmasi, type KonfirmasiState } from "@/app/actions/konfirmasi";

export type PilihanSasaran = {
  /** "termin-<id>" atau "tagihan-<id>". */
  value: string;
  label: string;
  jumlah: string;
  /** Sudah ada konfirmasi yang menunggu verifikasi untuk sasaran ini. */
  menunggu: boolean;
};

const inputClass =
  "w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:bg-canvas";
const labelClass = "mb-1 block text-[13px] font-medium text-ink";

function rupiah(value: string) {
  return `Rp ${Number(value).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
}

export function KonfirmasiForm({
  pilihan,
  awal,
  metodeBayar,
  hariIni,
  maksMb,
  accept,
  namaMahasiswa,
}: {
  pilihan: PilihanSasaran[];
  awal: string;
  metodeBayar: string[];
  hariIni: string;
  maksMb: number;
  accept: string;
  namaMahasiswa: string;
}) {
  const [state, action, pending] = useActionState<KonfirmasiState, FormData>(kirimKonfirmasi, {});
  const [sasaran, setSasaran] = useState(state.nilai?.sasaran ?? awal);
  const terpilih = pilihan.find((p) => p.value === sasaran);
  const nilai = state.nilai ?? {};

  if (pilihan.every((p) => p.menunggu)) {
    return (
      <>
        {state.sukses && (
          <p role="status" className="mb-3 flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2.5 text-sm font-medium text-success">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.sukses}
          </p>
        )}
        <p className="rounded-lg bg-canvas px-4 py-6 text-center text-sm text-muted">
          {pilihan.length === 0
            ? "Tidak ada tagihan yang perlu dikonfirmasi. Semua tagihan Anda sudah lunas."
            : "Semua tagihan yang belum lunas sudah dikonfirmasi dan sedang menunggu verifikasi Bagian Keuangan."}
        </p>
      </>
    );
  }

  return (
    // key: setelah berhasil terkirim, form dikosongkan dan pilihan kembali ke awal.
    <form key={state.sukses ?? "form"} action={action} className="space-y-4">
      {state.error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-medium text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.error}
        </p>
      )}
      {state.sukses && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2.5 text-sm font-medium text-success">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.sukses}
        </p>
      )}

      <div>
        <label htmlFor="sasaran" className={labelClass}>
          Tagihan yang dibayar
        </label>
        <select
          id="sasaran"
          name="sasaran"
          required
          value={terpilih && !terpilih.menunggu ? sasaran : ""}
          onChange={(e) => setSasaran(e.target.value)}
          className={inputClass}
        >
          <option value="" disabled>
            Pilih tagihan atau cicilan…
          </option>
          {pilihan.map((p) => (
            <option key={p.value} value={p.value} disabled={p.menunggu}>
              {p.label} · {rupiah(p.jumlah)}
              {p.menunggu ? " (menunggu verifikasi)" : ""}
            </option>
          ))}
        </select>
        {terpilih && !terpilih.menunggu && (
          <p className="mt-1.5 text-[13px] text-muted">
            Jumlah yang harus ditransfer: <span className="font-bold text-ink">{rupiah(terpilih.jumlah)}</span>
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tanggal_transfer" className={labelClass}>
            Tanggal transfer
          </label>
          <input
            id="tanggal_transfer"
            type="date"
            name="tanggal_transfer"
            max={hariIni}
            defaultValue={nilai.tanggal_transfer ?? hariIni}
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="metode_bayar" className={labelClass}>
            Metode pembayaran
          </label>
          <select
            id="metode_bayar"
            name="metode_bayar"
            required
            defaultValue={nilai.metode_bayar ?? metodeBayar[0] ?? ""}
            className={inputClass}
          >
            {metodeBayar.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bank_pengirim" className={labelClass}>
            Bank pengirim
          </label>
          <input
            id="bank_pengirim"
            name="bank_pengirim"
            placeholder="Mis. BSI, BRI, Mandiri"
            defaultValue={nilai.bank_pengirim}
            required
            minLength={2}
            maxLength={60}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="nama_pengirim" className={labelClass}>
            Nama pemilik rekening
          </label>
          <input
            id="nama_pengirim"
            name="nama_pengirim"
            defaultValue={nilai.nama_pengirim ?? namaMahasiswa}
            required
            minLength={3}
            maxLength={120}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="bukti" className={labelClass}>
          Bukti transfer
        </label>
        <input
          id="bukti"
          type="file"
          name="bukti"
          accept={accept}
          required
          aria-describedby="bukti-bantuan"
          className="block w-full text-sm text-muted file:mr-3 file:rounded-md file:border file:border-brand file:bg-white file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-brand hover:file:bg-brand-soft"
        />
        <p id="bukti-bantuan" className="mt-1 text-xs text-muted">
          Foto/tangkapan layar struk atau PDF bukti transfer (JPG, PNG, PDF), maksimal {maksMb} MB.
        </p>
      </div>

      <div>
        <label htmlFor="catatan" className={labelClass}>
          Catatan <span className="font-normal text-muted">(opsional)</span>
        </label>
        <textarea
          id="catatan"
          name="catatan"
          rows={2}
          maxLength={255}
          defaultValue={nilai.catatan}
          className={inputClass}
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center justify-center rounded-lg border border-brand bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "Mengirim…" : "Kirim Konfirmasi"}
      </button>
    </form>
  );
}

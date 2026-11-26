"use client";

import { useActionState, useState } from "react";
import { buatPembayaran, simulasiBayar } from "@/app/actions/pembayaran";
import { Pesan, inputClass, tombolBiasa, tombolUtama, type AksiState } from "@/components/staf/form";

export function BuatPembayaranForm({ sasaran, bank }: { sasaran: string; bank: Record<string, string> }) {
  const [state, action, pending] = useActionState<AksiState, FormData>(buatPembayaran, {});
  const [metode, setMetode] = useState("va");
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="sasaran" value={sasaran} />
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 text-[13px] font-medium">Metode pembayaran</legend>
        <label className="flex items-center gap-2"><input type="radio" name="metode" value="va" checked={metode === "va"} onChange={() => setMetode("va")} className="accent-brand" /> Virtual Account</label>
        <label className="flex items-center gap-2"><input type="radio" name="metode" value="qris" checked={metode === "qris"} onChange={() => setMetode("qris")} className="accent-brand" /> QRIS</label>
      </fieldset>
      {metode === "va" && (
        <div className="max-w-xs">
          <label htmlFor="bayar-bank" className="mb-1 block text-[13px] font-medium">Bank</label>
          <select id="bayar-bank" name="bank" className={inputClass}>
            {Object.entries(bank).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={tombolUtama}>{pending ? "Memproses…" : metode === "va" ? "Buat Nomor VA" : "Tampilkan QRIS"}</button>
        <Pesan state={state} />
      </div>
    </form>
  );
}

export function SimulasiBayarForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState<AksiState, FormData>(simulasiBayar, {});
  return (
    <form action={action} className="space-y-1.5">
      <input type="hidden" name="order_id" value={orderId} />
      <button type="submit" disabled={pending} className={tombolBiasa}>{pending ? "Memproses…" : "Simulasikan Bayar (sandbox)"}</button>
      <Pesan state={state} />
    </form>
  );
}

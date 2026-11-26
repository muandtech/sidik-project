"use client";

import { useActionState, useState } from "react";
import { ajukanKeringanan } from "@/app/actions/keringanan";
import { Pesan, inputClass, tombolUtama, type AksiState } from "@/components/staf/form";

const label = "mb-1 block text-[13px] font-medium text-ink";

/** Pengajuan cicilan/keringanan/dispensasi oleh mahasiswa (FR-KEU-08/09). */
export function KeringananForm({ tagihan, maksTermin }: { tagihan: { id: number; label: string; bisaCicil: boolean }[]; maksTermin: number }) {
  const [state, action, pending] = useActionState<AksiState, FormData>(ajukanKeringanan, {});
  const [jenis, setJenis] = useState("cicilan");
  const [tagihanId, setTagihanId] = useState(tagihan[0]?.id ?? 0);
  const pilih = tagihan.find((t) => t.id === tagihanId);
  if (tagihan.length === 0) return <p className="rounded-lg bg-canvas px-4 py-6 text-center text-sm text-muted">Tidak ada tagihan yang belum lunas.</p>;
  return (
    <form key={state.n} action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="kr-tagihan" className={label}>Tagihan</label>
          <select id="kr-tagihan" name="tagihan_id" value={tagihanId} onChange={(e) => setTagihanId(Number(e.target.value))} className={inputClass}>
            {tagihan.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="kr-jenis" className={label}>Jenis pengajuan</label>
          <select id="kr-jenis" name="jenis" value={jenis} onChange={(e) => setJenis(e.target.value)} className={inputClass}>
            <option value="cicilan" disabled={!pilih?.bisaCicil}>Cicilan per bulan{pilih?.bisaCicil ? "" : " (sudah dicicil)"}</option>
            <option value="keringanan">Keringanan nominal UKT</option>
            <option value="dispensasi">Dispensasi (penundaan bayar & buka KRS)</option>
          </select>
        </div>
        {jenis === "cicilan" && (
          <div>
            <label htmlFor="kr-termin" className={label}>Jumlah cicilan</label>
            <select id="kr-termin" name="jumlah_termin" defaultValue={Math.min(6, maksTermin)} className={inputClass}>
              {Array.from({ length: maksTermin - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}× per bulan</option>)}
            </select>
          </div>
        )}
        {jenis === "keringanan" && (
          <div>
            <label htmlFor="kr-nominal" className={label}>Nominal yang dimohonkan (Rp)</label>
            <input id="kr-nominal" name="nominal_diminta" inputMode="numeric" required className={inputClass} />
          </div>
        )}
      </div>
      <div>
        <label htmlFor="kr-alasan" className={label}>Alasan</label>
        <textarea id="kr-alasan" name="alasan" rows={4} required minLength={20} maxLength={2000} className={inputClass} placeholder="Jelaskan kondisi yang mendasari pengajuan" />
      </div>
      <div>
        <label htmlFor="kr-dok" className={label}>Dokumen pendukung (opsional: SKTM, surat keterangan, dll.)</label>
        <input id="kr-dok" type="file" name="dokumen" accept="image/jpeg,image/png,application/pdf" className="text-sm" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={tombolUtama}>{pending ? "Mengirim…" : "Kirim Pengajuan"}</button>
        <Pesan state={state} />
      </div>
    </form>
  );
}

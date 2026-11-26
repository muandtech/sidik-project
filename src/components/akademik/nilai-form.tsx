"use client";

import { startTransition, useActionState, useState } from "react";
import { simpanNilai } from "@/app/actions/nilai";
import { Pesan, inputClass, tombolBiasa, tombolUtama, type AksiState } from "@/components/staf/form";
import { toast } from "@/components/staf/toaster";

type Skala = { huruf: string; min_angka: string };
export type PesertaNilai = { krs_detail_id: number; nim: string; nama: string; nilai_angka: string | null };

/** Input nilai angka dengan pratinjau huruf real-time (FR-AK-14). */
export function NilaiForm({ kelasId, peserta, skala, terkunci }: { kelasId: number; peserta: PesertaNilai[]; skala: Skala[]; terkunci: boolean }) {
  const [state, action, pending] = useActionState<AksiState, FormData>(async (prev, data) => {
    const hasil = await simpanNilai(prev, data);
    // Setelah diajukan form terkunci dan hilang, jadi hasil juga ditampilkan sebagai toast.
    if (hasil.sukses) toast(hasil.sukses);
    return hasil;
  }, {});
  const [nilai, setNilai] = useState<Record<number, string>>(
    Object.fromEntries(peserta.map((p) => [p.krs_detail_id, p.nilai_angka === null ? "" : String(Number(p.nilai_angka))])),
  );
  const huruf = (v: string) => {
    const n = Number(v.replace(",", "."));
    if (v.trim() === "" || !Number.isFinite(n) || n < 0 || n > 100) return v.trim() ? "?" : "–";
    return skala.find((s) => n >= Number(s.min_angka))?.huruf ?? "–";
  };
  const kosong = peserta.filter((p) => !nilai[p.krs_detail_id]?.trim()).length;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="kelas_id" value={kelasId} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="bg-canvas text-[13px] font-semibold">
              <th scope="col" className="w-10 px-3 py-2.5">No</th>
              <th scope="col" className="px-3 py-2.5">Mahasiswa</th>
              <th scope="col" className="w-32 px-3 py-2.5">Nilai (0–100)</th>
              <th scope="col" className="w-20 px-3 py-2.5 text-center">Huruf</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {peserta.map((p, i) => (
              <tr key={p.krs_detail_id}>
                <td className="px-3 py-2 text-muted">{i + 1}</td>
                <td className="px-3 py-2">
                  <label htmlFor={`n-${p.krs_detail_id}`} className="font-medium">
                    {p.nama}
                  </label>
                  <span className="block text-xs text-muted">{p.nim}</span>
                </td>
                <td className="px-3 py-2">
                  <input
                    id={`n-${p.krs_detail_id}`}
                    name={`nilai_${p.krs_detail_id}`}
                    inputMode="decimal"
                    value={nilai[p.krs_detail_id]}
                    onChange={(e) => setNilai((n) => ({ ...n, [p.krs_detail_id]: e.target.value }))}
                    disabled={terkunci}
                    className={inputClass}
                  />
                </td>
                <td className={`px-3 py-2 text-center font-bold ${huruf(nilai[p.krs_detail_id]) === "?" ? "text-danger" : ""}`}>
                  {huruf(nilai[p.krs_detail_id])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!terkunci && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" name="aksi" value="simpan" disabled={pending} className={tombolBiasa}>
            Simpan Draf
          </button>
          <button type="submit" name="aksi" value="ajukan" disabled={pending || kosong > 0} className={tombolUtama} title={kosong ? `${kosong} nilai belum diisi` : undefined}>
            {pending ? "Memproses…" : "Ajukan ke Kaprodi"}
          </button>
          {kosong > 0 && <span className="text-xs text-muted">{kosong} nilai belum diisi</span>}
          <Pesan state={state} />
        </div>
      )}
    </form>
  );
}

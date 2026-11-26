"use client";

import { useActionState } from "react";
import { imporMaster, type HasilImpor } from "@/app/actions/master";
import { Pesan, tombolUtama } from "@/components/staf/form";

/** Impor CSV mahasiswa/dosen dengan laporan baris gagal (SD-S2-06). */
export function ImporForm({ jenis, kolom }: { jenis: "mahasiswa" | "dosen"; kolom: string }) {
  const [state, action, pending] = useActionState<HasilImpor, FormData>(imporMaster, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="_jenis" value={jenis} />
      <p className="text-xs text-muted">
        Simpan sheet Excel sebagai CSV (koma atau titik koma). Baris pertama berisi judul kolom:{" "}
        <code className="rounded bg-canvas px-1">{kolom}</code>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={`impor-${jenis}`} className="sr-only">
          Berkas CSV
        </label>
        <input id={`impor-${jenis}`} type="file" name="berkas" accept=".csv,text/csv" required className="text-sm" />
        <button type="submit" disabled={pending} className={tombolUtama}>
          {pending ? "Mengimpor…" : "Impor"}
        </button>
      </div>
      <Pesan state={state} />
      {state.gagal && state.gagal.length > 0 && (
        <div className="max-h-56 overflow-y-auto rounded-md border border-red-200 bg-red-50 p-3 text-xs text-danger">
          <p className="mb-1 font-semibold">Baris gagal:</p>
          <ul className="space-y-0.5">
            {state.gagal.map((g) => (
              <li key={g.baris}>
                Baris {g.baris}: {g.alasan}
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}

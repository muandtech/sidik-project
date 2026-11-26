"use client";

import { useState } from "react";
import { simpanSoal } from "@/app/actions/kuis";
import { AksiForm, Field, inputClass } from "@/components/form";

type Soal = { id: number; tipe: "pg" | "bs" | "isian" | "esai"; teks: string; opsi: string[]; kunci: string | null; skor: string };

/** Form soal bank soal; isian menyesuaikan tipe (PG, benar/salah, isian singkat, esai). */
export function FormSoal({ kodeMk, soal }: { kodeMk: string; soal?: Soal }) {
  const [tipe, setTipe] = useState<Soal["tipe"]>(soal?.tipe ?? "pg");
  const id = soal?.id ?? "baru";
  const opsi = soal?.opsi.length ? [...soal.opsi, "", ""].slice(0, Math.max(4, soal.opsi.length)) : ["", "", "", ""];
  return (
    <AksiForm action={simpanSoal} tombol={soal ? "Simpan Soal" : "Tambah Soal"} resetSukses={!soal}>
      <input type="hidden" name="kode_mk" value={kodeMk} />
      {soal && <input type="hidden" name="id" value={soal.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_100px]">
        <Field label="Tipe soal" htmlFor={`s-t-${id}`}>
          <select id={`s-t-${id}`} name="tipe" value={tipe} onChange={(e) => setTipe(e.target.value as Soal["tipe"])} className={inputClass}>
            <option value="pg">Pilihan ganda</option>
            <option value="bs">Benar / salah</option>
            <option value="isian">Isian singkat</option>
            <option value="esai">Esai (dinilai manual)</option>
          </select>
        </Field>
        <Field label="Skor" htmlFor={`s-s-${id}`}><input id={`s-s-${id}`} name="skor" type="number" min={0.5} step={0.5} defaultValue={soal ? Number(soal.skor) : 1} className={inputClass} /></Field>
      </div>
      <Field label="Teks soal" htmlFor={`s-x-${id}`}><textarea id={`s-x-${id}`} name="teks" required rows={3} defaultValue={soal?.teks} className={inputClass} /></Field>
      {tipe === "pg" && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs font-medium text-muted">Opsi (pilih kunci)</legend>
          {opsi.map((o, i) => (
            <label key={i} className="flex items-center gap-2">
              <input type="radio" name="kunci" value={i} defaultChecked={soal?.kunci === String(i)} className="accent-campus" aria-label={`Opsi ${String.fromCharCode(65 + i)} sebagai kunci`} />
              <span className="w-4 text-xs font-bold">{String.fromCharCode(65 + i)}</span>
              <input name="opsi" defaultValue={o} aria-label={`Opsi ${String.fromCharCode(65 + i)}`} className={inputClass} />
            </label>
          ))}
        </fieldset>
      )}
      {tipe === "bs" && (
        <Field label="Kunci" htmlFor={`s-k-${id}`}>
          <select id={`s-k-${id}`} name="kunci" defaultValue={soal?.kunci ?? "benar"} className={inputClass}><option value="benar">Benar</option><option value="salah">Salah</option></select>
        </Field>
      )}
      {tipe === "isian" && (
        <Field label="Jawaban benar (pisahkan alternatif dengan |)" htmlFor={`s-k-${id}`}><input id={`s-k-${id}`} name="kunci" defaultValue={soal?.kunci ?? ""} className={inputClass} /></Field>
      )}
    </AksiForm>
  );
}

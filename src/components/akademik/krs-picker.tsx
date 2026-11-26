"use client";

import { useActionState, useState } from "react";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { simpanKrs, tarikPengajuanKrs } from "@/app/actions/krs";
import { cariBentrok } from "@/lib/krs-bersama";

type AksiState = { error?: string; sukses?: string; n?: number };

export type KelasTawar = {
  kelas_id: number;
  mk_id: number;
  kode: string;
  nama: string;
  sks: number;
  semester: number;
  jenis: string;
  kelas: string;
  dosen: string | null;
  kuota: number;
  terisi: number;
  jadwal: { hari: number; mulai: string; selesai: string; ruang: string | null }[];
  prasyarat: string | null;
  sudahLulus: boolean;
};

const HARI = ["", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function Pesan({ state }: { state: AksiState }) {
  if (state.error)
    return (
      <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-medium text-danger">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.error}
      </p>
    );
  if (state.sukses)
    return (
      <p role="status" className="flex items-start gap-2 rounded-lg bg-green-50 px-3 py-2.5 text-sm font-medium text-success">
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> {state.sukses}
      </p>
    );
  return null;
}

/** Pemilihan kelas KRS dengan validasi real-time (SD-S2-09); server memvalidasi ulang saat disimpan. */
export function KrsPicker({
  penawaran,
  terpilihAwal,
  kursiSaya,
  maksSks,
  bisaUbah,
  hanyaAjukan,
  status,
  menungguPerubahan,
}: {
  penawaran: KelasTawar[];
  terpilihAwal: number[];
  /** Kelas yang kursinya sudah terhitung milik mahasiswa ini (KRS diajukan/disetujui). */
  kursiSaya: number[];
  maksSks: number;
  bisaUbah: boolean;
  hanyaAjukan: boolean;
  status: string | null;
  menungguPerubahan: boolean;
}) {
  const [state, action, pending] = useActionState<AksiState, FormData>(simpanKrs, {});
  const [tarikState, tarik, tarikPending] = useActionState<AksiState, FormData>(tarikPengajuanKrs, {});
  const [pilih, setPilih] = useState<number[]>(terpilihAwal);

  const terpilih = penawaran.filter((p) => pilih.includes(p.kelas_id));
  const total = terpilih.reduce((n, k) => n + k.sks, 0);
  const bentrok = cariBentrok(terpilih);
  const ganda = terpilih.filter((k, i) => terpilih.findIndex((x) => x.mk_id === k.mk_id) !== i).map((k) => k.kode);
  const masalah = [
    ...(total > maksSks ? [`Total ${total} SKS melebihi batas ${maksSks} SKS.`] : []),
    ...bentrok.map((b) => `Jadwal ${b}.`),
    ...ganda.map((k) => `${k} dipilih lebih dari satu kelas.`),
  ];
  const semesterList = [...new Set(penawaran.map((p) => p.semester))].sort((a, b) => a - b);

  function toggle(k: KelasTawar) {
    setPilih((lama) => (lama.includes(k.kelas_id) ? lama.filter((x) => x !== k.kelas_id) : [...lama, k.kelas_id]));
  }

  return (
    <form action={action} className="space-y-4">
      {pilih.map((id) => (
        <input key={id} type="hidden" name="kelas_id" value={id} />
      ))}

      <div className="sticky top-0 z-10 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <p className="text-sm">
            Total dipilih:{" "}
            <span className={`text-lg font-bold ${total > maksSks ? "text-danger" : "text-ink"}`}>
              {total} / {maksSks} SKS
            </span>{" "}
            <span className="text-muted">({terpilih.length} mata kuliah)</span>
          </p>
          {bisaUbah && (
            <div className="ml-auto flex flex-wrap gap-2">
              {!hanyaAjukan && (
                <button
                  type="submit"
                  name="aksi"
                  value="simpan"
                  disabled={pending}
                  className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-canvas disabled:opacity-60"
                >
                  Simpan Draf
                </button>
              )}
              <button
                type="submit"
                name="aksi"
                value="ajukan"
                disabled={pending || masalah.length > 0 || terpilih.length === 0}
                className="rounded-lg border border-brand bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                {pending ? "Memproses…" : hanyaAjukan ? "Ajukan Perubahan ke Kaprodi" : "Ajukan ke Dosen PA"}
              </button>
            </div>
          )}
          {(status === "diajukan" || menungguPerubahan) && (
            <button
              type="submit"
              formAction={tarik}
              disabled={tarikPending}
              className="ml-auto rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-canvas disabled:opacity-60"
            >
              {tarikPending ? "Memproses…" : "Tarik Pengajuan"}
            </button>
          )}
        </div>
        {masalah.length > 0 && (
          <ul className="mt-3 space-y-1 text-[13px] text-danger" aria-live="polite">
            {masalah.map((m) => (
              <li key={m} className="flex items-start gap-1.5">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {m}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 space-y-2">
          <Pesan state={state} />
          <Pesan state={tarikState} />
        </div>
      </div>

      {semesterList.map((smt) => (
        <section key={smt} className="rounded-xl border border-line bg-white">
          <h2 className="px-4 pt-4 pb-2 text-[15px] font-bold sm:px-5">Semester {smt}</h2>
          <div className="overflow-x-auto px-4 pb-4 sm:px-5">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="bg-canvas text-[13px] font-semibold">
                  <th scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Pilih</span></th>
                  <th scope="col" className="px-3 py-2.5">Mata Kuliah</th>
                  <th scope="col" className="px-3 py-2.5 text-right">SKS</th>
                  <th scope="col" className="px-3 py-2.5">Kelas</th>
                  <th scope="col" className="px-3 py-2.5">Jadwal</th>
                  <th scope="col" className="px-3 py-2.5">Dosen</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Kuota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {penawaran
                  .filter((p) => p.semester === smt)
                  .map((p) => {
                    const dipilih = pilih.includes(p.kelas_id);
                    const sisa = p.kuota - p.terisi + (kursiSaya.includes(p.kelas_id) ? 1 : 0);
                    const penuh = sisa <= 0 && !dipilih;
                    const kunci = !bisaUbah || Boolean(p.prasyarat) || penuh;
                    const id = `kelas-${p.kelas_id}`;
                    return (
                      <tr key={p.kelas_id} className={`align-top ${dipilih ? "bg-brand-soft/70" : ""} ${kunci && !dipilih ? "text-muted" : ""}`}>
                        <td className="px-3 py-2.5">
                          <input
                            id={id}
                            type="checkbox"
                            checked={dipilih}
                            disabled={kunci && !dipilih}
                            onChange={() => toggle(p)}
                            className="size-4 accent-brand"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <label htmlFor={id} className="font-semibold text-ink">
                            {p.nama}
                          </label>
                          <span className="block text-xs text-muted">
                            {p.kode} · {p.jenis}
                            {p.sudahLulus && " · sudah pernah lulus (mengulang)"}
                          </span>
                          {p.prasyarat && <span className="mt-0.5 block text-xs text-danger">{p.prasyarat}</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right">{p.sks}</td>
                        <td className="px-3 py-2.5">{p.kelas}</td>
                        <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                          {p.jadwal.map((j, i) => (
                            <span key={i} className="block">
                              {HARI[j.hari]} {j.mulai}–{j.selesai} · {j.ruang ?? "-"}
                            </span>
                          ))}
                        </td>
                        <td className="px-3 py-2.5 text-xs">{p.dosen ?? "-"}</td>
                        <td className={`px-3 py-2.5 text-right text-xs ${penuh ? "font-semibold text-danger" : ""}`}>
                          {penuh ? "Penuh" : `${Math.max(sisa, 0)} sisa`}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </form>
  );
}

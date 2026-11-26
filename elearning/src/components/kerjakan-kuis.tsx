"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { simpanJawaban } from "@/app/actions/kuis";

type SoalTampil = { id: number; tipe: "pg" | "bs" | "isian" | "esai"; teks: string; opsi: string[]; skor: number };

/**
 * Pengerjaan kuis: hitung mundur dari sisa waktu server, autosave berkala & saat jawaban berubah,
 * kirim otomatis ketika waktu habis (FR-EL-19, BR-EL-06). Koneksi putus → lanjutkan selama waktu tersisa.
 */
export function KerjakanKuis({ attemptId, soal, awal, sisaDetik, autosaveDetik, kembali }: { attemptId: number; soal: SoalTampil[]; awal: Record<string, string>; sisaDetik: number; autosaveDetik: number; kembali: string }) {
  const router = useRouter();
  const [jawaban, setJawaban] = useState(awal);
  const [sisa, setSisa] = useState(sisaDetik);
  const [status, setStatus] = useState("Tersimpan");
  const [, startTransition] = useTransition();
  // Versi jawaban: naik setiap ada perubahan; autosave hanya mengirim bila versi belum tersimpan.
  const [versi, setVersi] = useState(0);
  const tersimpan = useRef(0);
  const selesai = useRef(false);
  const ref = useRef({ jawaban, versi });
  useEffect(() => {
    ref.current = { jawaban, versi };
  }, [jawaban, versi]);

  const simpan = useCallback(
    async (akhir: boolean) => {
      if (selesai.current) return;
      const { jawaban: kirim, versi: v } = ref.current;
      if (!akhir && v === tersimpan.current) return;
      setStatus(akhir ? "Mengumpulkan…" : "Menyimpan…");
      try {
        const h = await simpanJawaban(attemptId, kirim, akhir);
        tersimpan.current = v;
        setStatus(h.pesan ?? "Tersimpan");
        if (h.selesai) {
          selesai.current = true;
          startTransition(() => router.push(kembali));
        }
      } catch {
        setStatus("Gagal menyimpan — periksa koneksi, akan dicoba lagi");
      }
    },
    [attemptId, kembali, router],
  );

  useEffect(() => {
    const mulai = Date.now();
    const t = setInterval(() => {
      const s = Math.max(0, sisaDetik - Math.floor((Date.now() - mulai) / 1000));
      setSisa(s);
      if (s === 0) {
        clearInterval(t);
        void simpan(true);
      }
    }, 1000);
    const a = setInterval(() => void simpan(false), autosaveDetik * 1000);
    const pergi = () => void simpan(false);
    window.addEventListener("beforeunload", pergi);
    return () => {
      clearInterval(t);
      clearInterval(a);
      window.removeEventListener("beforeunload", pergi);
    };
  }, [sisaDetik, autosaveDetik, simpan]);

  const ubah = (id: number, v: string) => {
    setStatus("Belum tersimpan");
    setVersi((x) => x + 1);
    setJawaban((j) => ({ ...j, [id]: v }));
  };
  const menit = Math.floor(sisa / 60);
  const terjawab = soal.filter((s) => (jawaban[s.id] ?? "").trim()).length;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-sm">
        <p className={`font-mono text-2xl font-bold ${sisa < 60 ? "text-danger" : "text-ink"}`} role="timer" aria-live="off">
          {String(menit).padStart(2, "0")}:{String(sisa % 60).padStart(2, "0")}
        </p>
        <p className="text-xs text-muted" aria-live="polite">{terjawab}/{soal.length} terjawab · {status}</p>
        <button
          type="button"
          onClick={() => window.confirm("Kumpulkan jawaban sekarang? Jawaban tidak dapat diubah lagi.") && void simpan(true)}
          className="rounded-lg bg-campus px-4 py-2 text-sm font-semibold text-white hover:bg-campus-dark"
        >
          Kumpulkan
        </button>
      </div>
      {soal.map((s, i) => (
        <fieldset key={s.id} className="rounded-xl border border-line bg-white p-4">
          <legend className="sr-only">Soal {i + 1}</legend>
          <p className="text-xs text-muted">Soal {i + 1} · {s.skor} poin</p>
          <p className="mt-1 text-[15px] whitespace-pre-line">{s.teks}</p>
          <div className="mt-3 space-y-2">
            {s.tipe === "pg" &&
              s.opsi.map((o, j) => (
                <label key={j} className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-canvas">
                  <input type="radio" name={`s${s.id}`} checked={jawaban[s.id] === String(j)} onChange={() => ubah(s.id, String(j))} className="mt-1 accent-campus" />
                  <span><span className="font-semibold">{String.fromCharCode(65 + j)}.</span> {o}</span>
                </label>
              ))}
            {s.tipe === "bs" &&
              ["benar", "salah"].map((o) => (
                <label key={o} className="flex items-center gap-2 rounded-md px-2 py-1.5 capitalize hover:bg-canvas">
                  <input type="radio" name={`s${s.id}`} checked={jawaban[s.id] === o} onChange={() => ubah(s.id, o)} className="accent-campus" /> {o}
                </label>
              ))}
            {s.tipe === "isian" && <input aria-label={`Jawaban soal ${i + 1}`} value={jawaban[s.id] ?? ""} onChange={(e) => ubah(s.id, e.target.value)} className="w-full rounded-md border border-line px-3 py-2 text-sm" />}
            {s.tipe === "esai" && <textarea aria-label={`Jawaban soal ${i + 1}`} rows={6} value={jawaban[s.id] ?? ""} onChange={(e) => ubah(s.id, e.target.value)} className="w-full rounded-md border border-line px-3 py-2 text-sm" />}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

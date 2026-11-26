"use client";

import { useEffect, useState } from "react";
import { CircleCheck, X } from "lucide-react";

export const EVENT_TOAST = "sidik:toast";

/** Menampilkan pesan sukses aksi meskipun form asalnya hilang setelah halaman diperbarui. */
export function Toaster() {
  const [pesan, setPesan] = useState<{ id: number; teks: string }[]>([]);
  useEffect(() => {
    const tangkap = (e: Event) => {
      const teks = (e as CustomEvent<string>).detail;
      const id = Date.now() + Math.random();
      setPesan((p) => [...p.slice(-2), { id, teks }]);
      setTimeout(() => setPesan((p) => p.filter((x) => x.id !== id)), 6000);
    };
    window.addEventListener(EVENT_TOAST, tangkap);
    return () => window.removeEventListener(EVENT_TOAST, tangkap);
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2 print:hidden">
      {pesan.map((p) => (
        <div key={p.id} role="status" data-toast className="pointer-events-auto flex items-start gap-2 rounded-lg border border-green-200 bg-white px-3.5 py-3 text-sm shadow-lg">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span className="flex-1">{p.teks}</span>
          <button type="button" onClick={() => setPesan((x) => x.filter((y) => y.id !== p.id))} aria-label="Tutup" className="text-muted hover:text-ink">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

export function toast(teks: string) {
  window.dispatchEvent(new CustomEvent(EVENT_TOAST, { detail: teks }));
}

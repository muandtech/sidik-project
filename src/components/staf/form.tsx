"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { toast } from "@/components/staf/toaster";

export type AksiState = { error?: string; sukses?: string; n?: number };
type Aksi = (prev: AksiState, formData: FormData) => Promise<AksiState>;

export const inputClass =
  "w-full rounded-md border border-line bg-white px-2.5 py-2 text-[13px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:bg-canvas";
export const tombolUtama =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-brand bg-brand px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-brand-dark disabled:opacity-60";
export const tombolBiasa =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-[13px] font-semibold text-ink hover:bg-canvas disabled:opacity-60";
export const tombolBahaya =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-danger bg-white px-3 py-2 text-[13px] font-semibold text-danger hover:bg-red-50 disabled:opacity-60";

export function Pesan({ state }: { state: AksiState }) {
  if (state.error) {
    return (
      <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-danger">
        <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {state.error}
      </p>
    );
  }
  if (state.sukses) {
    return (
      <p role="status" className="flex items-start gap-1.5 text-xs font-medium text-success">
        <CircleCheck className="mt-px size-3.5 shrink-0" aria-hidden /> {state.sukses}
      </p>
    );
  }
  return null;
}

/**
 * Form untuk server action staf. Pesan sukses/gagal tampil di bawah form; isian dikosongkan setelah sukses
 * bila `resetSukses` (untuk form tambah). `konfirmasi` menampilkan dialog konfirmasi bawaan browser.
 */
export function AksiForm({
  action,
  children,
  tombol,
  varian = "utama",
  className = "",
  resetSukses = false,
  konfirmasi,
  id,
}: {
  id?: string;
  action: Aksi;
  children?: ReactNode;
  tombol: string;
  varian?: "utama" | "biasa" | "bahaya";
  className?: string;
  resetSukses?: boolean;
  konfirmasi?: string;
}) {
  // Pesan sukses juga dikirim sebagai toast karena form bisa hilang setelah halaman diperbarui.
  const [state, formAction, pending] = useActionState<AksiState, FormData>(async (prev, data) => {
    const hasil = await action(prev, data);
    if (hasil.sukses) toast(hasil.sukses);
    return hasil;
  }, {});
  const kelasTombol = varian === "utama" ? tombolUtama : varian === "bahaya" ? tombolBahaya : tombolBiasa;
  return (
    <form
      id={id}
      key={resetSukses ? state.n : undefined}
      // Dikirim lewat transition (bukan prop action) agar isian tidak ikut dikosongkan React saat validasi gagal.
      onSubmit={(e) => {
        e.preventDefault();
        if (konfirmasi && !window.confirm(konfirmasi)) return;
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => formAction(data));
      }}
      className={`space-y-2 ${className}`}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={kelasTombol}>
          {pending ? "Memproses…" : tombol}
        </button>
        <Pesan state={state} />
      </div>
    </form>
  );
}

export function Field({
  label,
  htmlFor,
  children,
  bantuan,
  className = "",
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
  bantuan?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-muted">
        {label}
      </label>
      {children}
      {bantuan && <p className="mt-1 text-[11px] text-muted">{bantuan}</p>}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { gantiPassword, mintaResetPassword, resetPassword, type PasswordState } from "@/app/actions/password";

const input =
  "w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/30";
const label = "mb-1 block text-[13px] font-medium text-ink";
const tombol =
  "inline-flex w-full items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60 sm:w-auto";

function Pesan({ state }: { state: PasswordState }) {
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

function FieldPasswordBaru({ minPanjang }: { minPanjang: number }) {
  return (
    <>
      <div>
        <label htmlFor="password" className={label}>
          Password baru
        </label>
        <input id="password" name="password" type="password" required minLength={minPanjang} autoComplete="new-password" className={input} aria-describedby="kebijakan" />
        <p id="kebijakan" className="mt-1 text-xs text-muted">
          Minimal {minPanjang} karakter, kombinasi huruf dan angka.
        </p>
      </div>
      <div>
        <label htmlFor="konfirmasi" className={label}>
          Ulangi password baru
        </label>
        <input id="konfirmasi" name="konfirmasi" type="password" required autoComplete="new-password" className={input} />
      </div>
    </>
  );
}

export function LupaPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(mintaResetPassword, {});
  return (
    <form action={action} className="space-y-4">
      <Pesan state={state} />
      {state.tautanDev && (
        <p className="rounded-lg border border-dashed border-brand bg-brand-soft px-3 py-2.5 text-xs break-all">
          <span className="font-semibold">Mode development (SMTP belum diatur):</span>{" "}
          <a href={state.tautanDev} className="font-semibold text-brand underline">
            buka tautan reset
          </a>
        </p>
      )}
      <div>
        <label htmlFor="identifier" className={label}>
          NIM / NIDN / Username / Email
        </label>
        <input id="identifier" name="identifier" required autoComplete="username" className={input} />
      </div>
      <button type="submit" disabled={pending} className={tombol}>
        {pending ? "Mengirim…" : "Kirim Tautan Reset"}
      </button>
    </form>
  );
}

export function ResetPasswordForm({ token, minPanjang }: { token: string; minPanjang: number }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(resetPassword, {});
  if (state.sukses) {
    return (
      <div className="space-y-4">
        <Pesan state={state} />
        <Link href="/login" className={tombol}>
          Ke Halaman Login
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <Pesan state={state} />
      <input type="hidden" name="token" value={token} />
      <FieldPasswordBaru minPanjang={minPanjang} />
      <button type="submit" disabled={pending} className={tombol}>
        {pending ? "Menyimpan…" : "Simpan Password Baru"}
      </button>
    </form>
  );
}

export function GantiPasswordForm({ minPanjang }: { minPanjang: number }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(gantiPassword, {});
  return (
    <form key={state.sukses} action={action} className="max-w-md space-y-4">
      <Pesan state={state} />
      <div>
        <label htmlFor="lama" className={label}>
          Password lama
        </label>
        <input id="lama" name="lama" type="password" required autoComplete="current-password" className={input} />
      </div>
      <FieldPasswordBaru minPanjang={minPanjang} />
      <button type="submit" disabled={pending} className={tombol}>
        {pending ? "Menyimpan…" : "Ganti Password"}
      </button>
    </form>
  );
}

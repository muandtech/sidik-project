import type { Metadata } from "next";
import { connection } from "next/server";
import { AuthHalaman } from "@/components/auth/auth-halaman";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { getPengaturan } from "@/lib/konfigurasi";

export const metadata: Metadata = { title: "Reset Password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  await connection();
  const { token } = await searchParams;
  const min = Number((await getPengaturan()).password_min_panjang) || 8;
  return (
    <AuthHalaman judul="Buat Password Baru" deskripsi="Setelah disimpan, semua session lama akan diakhiri.">
      {typeof token === "string" && token ? (
        <ResetPasswordForm token={token} minPanjang={min} />
      ) : (
        <p className="text-sm text-danger">Tautan reset tidak lengkap. Buka tautan dari email Anda atau minta tautan baru.</p>
      )}
    </AuthHalaman>
  );
}

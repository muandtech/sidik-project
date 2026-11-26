import type { Metadata } from "next";
import { connection } from "next/server";
import { AuthHalaman } from "@/components/auth/auth-halaman";
import { LupaPasswordForm } from "@/components/auth/password-forms";
import { getPengaturan } from "@/lib/konfigurasi";

export const metadata: Metadata = { title: "Lupa Password" };

// FR-POR-09: tautan reset dikirim ke email terdaftar.
export default async function LupaPasswordPage() {
  await connection();
  const pengaturan = await getPengaturan();
  return (
    <AuthHalaman judul="Lupa Password" deskripsi="Tautan untuk membuat password baru akan dikirim ke email akun Anda.">
      <LupaPasswordForm />
      {pengaturan.login_bantuan_lupa_password && (
        <p className="mt-4 text-xs leading-relaxed text-muted">{pengaturan.login_bantuan_lupa_password}</p>
      )}
    </AuthHalaman>
  );
}

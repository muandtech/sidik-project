import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthHalaman } from "@/components/auth/auth-halaman";
import { getPengaturan } from "@/lib/konfigurasi";
import { getSessionUser, homeFor } from "@/lib/session";

export const metadata: Metadata = { title: "E-Learning" };

/**
 * Launcher E-Learning (FR-POR-15, UC-SD-18): membuka Sistem E-Learning, yang memulai login OIDC ke SIDIK.
 * Karena session SIDIK sudah ada, pengguna tidak perlu login ulang.
 */
export default async function LauncherElearning() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/elearning");
  const { elearning_url } = await getPengaturan();
  if (elearning_url) redirect(`${elearning_url.replace(/\/$/, "")}/login`);
  return (
    <AuthHalaman judul="E-Learning" deskripsi="Sistem E-Learning belum dihubungkan.">
      <p className="text-sm text-muted">
        Alamat Sistem E-Learning belum diatur. Superadmin dapat mengisinya di Konfigurasi Institusi (kunci <code>elearning_url</code>)
        setelah E-Learning terdaftar sebagai client SSO.
      </p>
      <p className="mt-4 text-sm">
        <a href={homeFor(user.role)} className="font-semibold text-brand hover:underline">
          Kembali ke beranda
        </a>
      </p>
    </AuthHalaman>
  );
}

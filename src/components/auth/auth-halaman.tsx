import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { connection } from "next/server";
import { getPengaturan } from "@/lib/konfigurasi";

/** Bingkai halaman publik (lupa/reset password) dengan gaya yang sama seperti halaman login. */
export async function AuthHalaman({ judul, deskripsi, children }: { judul: string; deskripsi: string; children: ReactNode }) {
  // Identitas institusi dibaca dari database saat request, bukan saat build.
  await connection();
  const pengaturan = await getPengaturan();
  return (
    <div className="flex min-h-screen flex-col bg-login">
      <main className="flex flex-1 flex-col items-center px-4 pt-8 pb-16">
        <section className="w-full max-w-[440px] rounded-xl border border-white/50 bg-white px-5 py-7 shadow-lg shadow-black/10 sm:px-8">
          <div className="flex flex-col items-center text-center">
            <Image src={pengaturan.logo} alt={`Logo ${pengaturan.nama_institusi}`} width={60} height={60} priority />
            <h1 className="mt-3 text-xl font-bold text-ink">{judul}</h1>
            <p className="mt-1 text-sm text-muted">{deskripsi}</p>
          </div>
          <hr className="my-5 border-line" />
          {children}
          <p className="mt-5 text-center text-sm">
            <Link href="/login" className="font-semibold text-brand hover:underline">
              Kembali ke Login
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}

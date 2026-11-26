"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { gantiRole, logout } from "@/app/actions/auth";
import { MenuIcon } from "@/components/portal/menu-icon";
import { Toaster } from "@/components/staf/toaster";

export type NavStaf = { judul: string; items: { href: string; label: string; ikon: string; badge?: number }[] };

/** Rangka Portal Staf (dosen, kaprodi, BAAK, pimpinan, superadmin): header, pengalih role, sidebar per izin. */
export function StafShell({
  user,
  branding,
  nav,
  children,
}: {
  user: { nama: string; roleAktif: string; roles: { value: string; label: string }[] };
  branding: { judul: string; logo: string; namaInstitusi: string };
  nav: NavStaf[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [buka, setBuka] = useState(false);
  // Item paling spesifik yang cocok dengan URL saat ini yang ditandai aktif.
  const semua = nav.flatMap((g) => g.items);
  const aktif = semua
    .filter((i) => pathname === i.href || (i.href !== "/staf" && pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const sidebar = (
    <nav aria-label="Menu staf" className="space-y-4 py-3">
      {nav.map((grup) => (
        <div key={grup.judul}>
          <p className="px-4 pb-1 text-[11px] font-bold tracking-wide text-muted uppercase">{grup.judul}</p>
          <ul>
            {grup.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setBuka(false)}
                  aria-current={item.href === aktif ? "page" : undefined}
                  className={`flex items-center gap-2.5 border-l-[3px] px-4 py-2 text-[13px] font-medium transition ${
                    item.href === aktif ? "border-brand bg-brand-soft text-ink" : "border-transparent text-ink hover:bg-canvas"
                  }`}
                >
                  <MenuIcon ikon={item.ikon} className="size-4 shrink-0 text-brand" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {item.badge ? (
                    <span className="rounded-full bg-brand px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-brand print:hidden">
        <div className="flex h-[68px] items-center gap-3 px-4 sm:h-[76px]">
          <button
            type="button"
            onClick={() => setBuka(true)}
            className="rounded-md p-1.5 text-white hover:bg-white/15 lg:hidden"
            aria-label="Buka menu"
          >
            <Menu className="size-6" aria-hidden />
          </button>
          <Link href="/staf" className="flex min-w-0 items-center gap-3">
            <Image src={branding.logo} alt={`Logo ${branding.namaInstitusi}`} width={52} height={52} className="size-10 shrink-0 sm:size-12" priority />
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-white sm:text-xl">{branding.judul}</p>
              <p className="text-xs text-white/90">Portal {user.roleAktif}</p>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <p className="hidden text-right text-[13px] text-white md:block">
              <span className="block font-semibold">{user.nama}</span>
              <span className="text-white/80">{user.roleAktif}</span>
            </p>
            {user.roles.length > 1 && (
              <form action={gantiRole} className="hidden sm:block">
                <label htmlFor="ganti-role" className="sr-only">
                  Ganti role aktif
                </label>
                <select
                  id="ganti-role"
                  name="role"
                  defaultValue={user.roles.find((r) => r.label === user.roleAktif)?.value}
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                  className="rounded-lg border-0 bg-white/95 px-2 py-2 text-[13px] font-semibold text-ink"
                >
                  {user.roles.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </form>
            )}
            <form action={logout}>
              <button
                type="submit"
                className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-ink shadow-sm hover:bg-brand-soft"
              >
                <LogOut className="size-4 text-brand" aria-hidden />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="hidden w-[230px] shrink-0 border-r border-line bg-white lg:block print:hidden">{sidebar}</aside>
        {buka && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu staf">
            <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setBuka(false)} aria-label="Tutup menu" />
            <div className="absolute inset-y-0 left-0 w-72 max-w-[85%] overflow-y-auto bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <p className="font-bold">Menu</p>
                <button type="button" onClick={() => setBuka(false)} aria-label="Tutup menu" className="rounded p-1 hover:bg-canvas">
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              {user.roles.length > 1 && (
                <form action={gantiRole} className="border-b border-line p-4 sm:hidden">
                  <label htmlFor="ganti-role-m" className="mb-1 block text-xs text-muted">
                    Role aktif
                  </label>
                  <select
                    id="ganti-role-m"
                    name="role"
                    defaultValue={user.roles.find((r) => r.label === user.roleAktif)?.value}
                    onChange={(e) => e.currentTarget.form?.requestSubmit()}
                    className="w-full rounded-md border border-line px-2 py-2 text-sm"
                  >
                    {user.roles.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </form>
              )}
              {sidebar}
            </div>
          </div>
        )}
        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

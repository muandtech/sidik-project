"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Bell, BookOpen, ChartColumn, ClipboardList, House, LogOut, Settings, Undo2 } from "lucide-react";
import { keluar } from "@/app/actions/auth";
import { Toaster } from "@/components/toaster";

const IKON = { House, BookOpen, ClipboardList, ChartColumn, Settings, Bell } as const;
export type NavItem = { href: string; label: string; ikon: keyof typeof IKON; badge?: number };

/** Rangka E-Learning: warna kampus (hijau) agar jelas berbeda dari SIDIK. */
export function Shell({ user, nav, sidikUrl, children }: { user: { nama: string; peran: string }; nav: NavItem[]; sidikUrl: string; children: ReactNode }) {
  const path = usePathname();
  const aktif = nav.filter((n) => path === n.href || (n.href !== "/" && path.startsWith(`${n.href}/`)) || (n.href !== "/" && path === n.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? (path === "/" ? "/" : "");
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-campus print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <Image src="/logo-iais.png" alt="Logo IAI Sukabumi" width={40} height={40} className="size-9 shrink-0" priority />
            <span className="truncate text-lg font-bold text-white">E-Learning</span>
          </Link>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <p className="hidden text-right text-[13px] text-white md:block">
              <span className="block font-semibold">{user.nama}</span>
              <span className="text-white/80">{user.peran}</span>
            </p>
            <a href={sidikUrl} className="hidden items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-[13px] font-semibold text-white hover:bg-white/25 sm:flex">
              <Undo2 className="size-4" aria-hidden /> SIDIK
            </a>
            <form action={keluar}>
              <button type="submit" className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-[13px] font-semibold text-ink hover:bg-green-50">
                <LogOut className="size-4 text-campus" aria-hidden />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </form>
          </div>
        </div>
        <nav aria-label="Menu utama" className="border-t border-white/15">
          <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 sm:px-4">
            {nav.map((n) => {
              const Ikon = IKON[n.ikon];
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={aktif === n.href ? "page" : undefined}
                    className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap ${aktif === n.href ? "border-white text-white" : "border-transparent text-white/80 hover:text-white"}`}
                  >
                    <Ikon className="size-4" aria-hidden />
                    {n.label}
                    {n.badge ? <span className="rounded-full bg-white px-1.5 text-[11px] text-campus">{n.badge}</span> : null}
                  </Link>
                </li>
              );
            })}
            <li className="sm:hidden">
              <a href={sidikUrl} className="flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap text-white/80">
                <Undo2 className="size-4" aria-hidden /> SIDIK
              </a>
            </li>
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">{children}</main>
      <Toaster />
    </div>
  );
}

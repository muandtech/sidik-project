"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MENU = [
  { href: "/admin-keuangan", label: "Rekap Pembayaran" },
  { href: "/admin-keuangan/konfirmasi", label: "Konfirmasi", badgeKey: "konfirmasi" },
  { href: "/admin-keuangan/keringanan", label: "Cicilan & Keringanan", badgeKey: "keringanan" },
  { href: "/admin-keuangan/terbitkan", label: "Terbitkan Tagihan" },
  { href: "/admin-keuangan/tarif", label: "Tarif UKT" },
  { href: "/admin-keuangan/rekonsiliasi", label: "Rekonsiliasi" },
  { href: "/admin-keuangan/laporan", label: "Laporan" },
] as const;

/** Tab navigasi Portal Admin Keuangan. */
export function AdminKeuanganNav({ badge }: { badge: Partial<Record<"konfirmasi" | "keringanan", number>> }) {
  const pathname = usePathname();
  // Halaman kelola tagihan dibuka dari rekap, jadi ikut menandai tab Rekap.
  const aktif =
    MENU.filter((m) => m.href !== "/admin-keuangan" && pathname.startsWith(m.href)).at(0)?.href ?? "/admin-keuangan";

  return (
    <nav aria-label="Menu Admin Keuangan" className="border-b border-line bg-white print:hidden">
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
        {MENU.map((item) => {
          const n = "badgeKey" in item ? badge[item.badgeKey] : 0;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={item.href === aktif ? "page" : undefined}
                className={`flex items-center gap-2 border-b-2 px-3 py-3 text-[13px] font-semibold whitespace-nowrap uppercase transition ${
                  item.href === aktif ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {item.label}
                {n ? (
                  <span className="rounded-full bg-brand px-1.5 py-0.5 text-[11px] leading-none text-white">
                    {n}
                    <span className="sr-only"> menunggu</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

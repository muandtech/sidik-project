"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TAB = [
  ["", "Pertemuan & Materi"],
  ["/tugas", "Tugas"],
  ["/kuis", "Kuis & Ujian"],
  ["/presensi", "Presensi"],
  ["/forum", "Forum"],
  ["/peserta", "Peserta"],
  ["/nilai", "Nilai"],
] as const;

export function TabKelas({ id }: { id: number }) {
  const path = usePathname();
  const dasar = `/kelas/${id}`;
  const aktif = TAB.filter(([s]) => (s === "" ? path === dasar : path.startsWith(dasar + s))).at(-1)?.[0];
  return (
    <nav aria-label="Menu kelas" className="mb-5 overflow-x-auto rounded-xl border border-line bg-white print:hidden">
      <ul className="flex">
        {TAB.map(([s, l]) => (
          <li key={s}>
            <Link href={dasar + s} aria-current={aktif === s ? "page" : undefined} className={`block border-b-2 px-4 py-3 text-[13px] font-semibold whitespace-nowrap ${aktif === s ? "border-campus text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {l}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

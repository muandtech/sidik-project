import Link from "next/link";
import type { KelasRingkas } from "@/lib/kelas";

export function KartuKelas({ k }: { k: KelasRingkas }) {
  return (
    <Link href={`/kelas/${k.id}`} className="block rounded-xl border border-line bg-white p-4 transition hover:border-campus hover:shadow-sm">
      <p className="text-xs font-semibold text-campus">{k.kode_mk} · Kelas {k.nama_kelas} · {k.sks} SKS</p>
      <p className="mt-1 font-bold text-ink">{k.nama_mk}</p>
      <p className="mt-1 text-xs text-muted">{k.dosen ?? "Dosen belum ditetapkan"}</p>
      <p className="mt-2 text-xs text-muted">{k.peserta} peserta · {k.tahun_akademik}{k.status === "arsip" ? " · arsip" : ""}</p>
    </Link>
  );
}

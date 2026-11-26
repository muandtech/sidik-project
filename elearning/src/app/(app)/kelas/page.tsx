import type { Metadata } from "next";
import { KartuKelas } from "@/components/kartu-kelas";
import { EmptyState, PageHeader } from "@/components/ui";
import { kelasSaya } from "@/lib/kelas";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Kelas Saya" };

// FR-EL-02: kelas semester aktif dan arsip semester lalu.
export default async function KelasSayaPage() {
  const user = await requireUser();
  const kelas = await kelasSaya(user);
  const aktif = kelas.filter((k) => k.status === "aktif");
  const arsip = kelas.filter((k) => k.status === "arsip");
  return (
    <>
      <PageHeader boxed title="Kelas Saya" description="Kelas terbentuk otomatis dari SIDIK; peserta mengikuti KRS yang disetujui." />
      {aktif.length === 0 ? <EmptyState>Belum ada kelas aktif.</EmptyState> : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{aktif.map((k) => <KartuKelas key={k.id} k={k} />)}</div>}
      {arsip.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-[17px] font-bold">Arsip Semester Lalu</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{arsip.map((k) => <KartuKelas key={k.id} k={k} />)}</div>
        </>
      )}
    </>
  );
}

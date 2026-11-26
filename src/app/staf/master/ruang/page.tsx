import type { Metadata } from "next";
import { MasterSeksi } from "@/components/staf/master-crud";
import { PageHeader } from "@/components/ui";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Ruang" };

export default async function RuangPage({ searchParams }: PageProps<"/staf/master/ruang">) {
  const user = await requireIzin("master", "R");
  return (
    <>
      <PageHeader boxed title="Ruang Kuliah" description="Ruang dipakai untuk penjadwalan dan deteksi bentrok (FR-AK-05)." />
      <MasterSeksi jenis="ruang" user={user} params={await searchParams} />
    </>
  );
}

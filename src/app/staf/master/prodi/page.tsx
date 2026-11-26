import type { Metadata } from "next";
import { MasterSeksi } from "@/components/staf/master-crud";
import { PageHeader } from "@/components/ui";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Fakultas & Prodi" };

export default async function ProdiPage({ searchParams }: PageProps<"/staf/master/prodi">) {
  const user = await requireIzin("master", "R");
  const params = await searchParams;
  return (
    <>
      <PageHeader boxed title="Fakultas & Program Studi" description="Struktur akademik (FR-AK-01). Data yang sudah dipakai hanya dapat dinonaktifkan." />
      <MasterSeksi jenis="fakultas" user={user} params={params} />
      <MasterSeksi jenis="prodi" user={user} params={params} />
    </>
  );
}

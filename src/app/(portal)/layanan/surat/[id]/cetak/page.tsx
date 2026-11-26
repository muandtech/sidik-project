import type { Metadata } from "next";
import { SuratCetak } from "@/components/akademik/surat-cetak";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Cetak Surat" };

export default async function CetakSuratMahasiswa({ params }: PageProps<"/layanan/surat/[id]/cetak">) {
  const user = await requireIzin("surat", "R");
  return <SuratCetak id={Number((await params).id) || 0} mahasiswaId={user.mahasiswaId ?? -1} kembali="/layanan/surat" />;
}

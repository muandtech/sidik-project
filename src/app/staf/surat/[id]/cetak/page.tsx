import type { Metadata } from "next";
import { SuratCetak } from "@/components/akademik/surat-cetak";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Cetak Surat" };

export default async function CetakSuratStaf({ params }: PageProps<"/staf/surat/[id]/cetak">) {
  await requireIzin("surat", "R");
  return <SuratCetak id={Number((await params).id) || 0} kembali="/staf/surat" />;
}

import type { Metadata } from "next";
import { KeringananAdmin } from "@/components/keuangan/keringanan-admin";
import { requireIzin } from "@/lib/rbac";

export const metadata: Metadata = { title: "Cicilan & Keringanan" };

export default async function KeringananPage({ searchParams }: PageProps<"/admin-keuangan/keringanan">) {
  await requireIzin("keringanan", "R");
  const { status } = await searchParams;
  return <KeringananAdmin status={typeof status === "string" ? status : "diajukan"} />;
}

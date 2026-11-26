import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DaftarNotifikasi } from "@/components/notifikasi/daftar-notifikasi";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = { title: "Notifikasi" };

export default async function NotifikasiPage({ searchParams }: PageProps<"/staf/notifikasi">) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { filter } = await searchParams;
  return <DaftarNotifikasi userId={user.userId} filter={filter === "belum" ? "belum" : ""} />;
}

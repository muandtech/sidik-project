import { redirect } from "next/navigation";
import { Shell, type NavItem } from "@/components/shell";
import { queryOne } from "@/lib/db";
import { LABEL_ROLE, getUser } from "@/lib/session";
import { SIDIK_URL } from "@/lib/sidik";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  if (!user) redirect("/login");
  const notif = await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM notifikasi WHERE sidik_user_id = ? AND dibaca_at IS NULL", [user.sidikUserId]);
  const dosen = user.role === "dosen" || user.role === "kaprodi";
  const nav: NavItem[] = [
    { href: "/", label: "Beranda", ikon: "House" },
    { href: "/kelas", label: "Kelas Saya", ikon: "BookOpen" },
    ...(dosen ? [{ href: "/bank-soal", label: "Bank Soal", ikon: "ClipboardList" as const }] : []),
    ...(user.role === "kaprodi" || user.role === "pimpinan" || user.role === "admin" ? [{ href: "/monitoring", label: "Monitoring", ikon: "ChartColumn" as const }] : []),
    ...(user.role === "admin" ? [{ href: "/admin", label: "Administrasi", ikon: "Settings" as const }] : []),
    { href: "/notifikasi", label: "Notifikasi", ikon: "Bell", badge: Number(notif?.n ?? 0) },
  ];
  return (
    <Shell user={{ nama: user.nama, peran: LABEL_ROLE[user.role] }} nav={nav} sidikUrl={SIDIK_URL()}>
      {children}
    </Shell>
  );
}

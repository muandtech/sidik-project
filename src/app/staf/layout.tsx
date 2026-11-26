import { redirect } from "next/navigation";
import { StafShell } from "@/components/staf/staf-shell";
import { queryOne } from "@/lib/db";
import { getPengaturan } from "@/lib/konfigurasi";
import { getNavStaf } from "@/lib/nav-staf";
import { LABEL_ROLE, getSessionUser } from "@/lib/session";

// Portal Staf: dosen, kaprodi, BAAK, keuangan, pimpinan, superadmin (SD-S2-03). Menu mengikuti izin role aktif.
export default async function StafLayout({ children }: LayoutProps<"/staf">) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role === "mahasiswa") redirect("/dashboard");

  const [pengaturan, belumDibaca] = await Promise.all([
    getPengaturan(),
    queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM notifikasi WHERE user_id = ? AND dibaca_at IS NULL", [user.userId]),
  ]);
  const nav = await getNavStaf(user, { "/staf/notifikasi": Number(belumDibaca?.n ?? 0) });

  return (
    <StafShell
      user={{
        nama: user.nama,
        roleAktif: LABEL_ROLE[user.role],
        roles: user.roles.map((r) => ({ value: r, label: LABEL_ROLE[r] })),
      }}
      branding={{ judul: pengaturan.judul_portal, logo: pengaturan.logo, namaInstitusi: pengaturan.nama_institusi }}
      nav={nav}
    >
      {children}
    </StafShell>
  );
}

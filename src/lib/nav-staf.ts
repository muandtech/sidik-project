import "server-only";
import type { NavStaf } from "@/components/staf/staf-shell";
import { getIzinRole } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";

type Item = NavStaf["items"][number] & { boleh: (izin: Set<string>, user: SessionUser) => boolean };

const ada = (...kunci: string[]) => (izin: Set<string>) => kunci.some((k) => izin.has(k));

const MENU: { judul: string; items: Item[] }[] = [
  {
    judul: "Umum",
    items: [
      { href: "/staf", label: "Dashboard", ikon: "House", boleh: () => true },
      { href: "/staf/notifikasi", label: "Notifikasi", ikon: "Bell", boleh: () => true },
      { href: "/staf/laporan", label: "Dashboard Eksekutif", ikon: "ChartPie", boleh: ada("laporan:R") },
      { href: "/admin-keuangan", label: "Portal Keuangan", ikon: "Wallet", boleh: (_i, u) => u.role === "keuangan" },
      { href: "/elearning", label: "Buka E-Learning", ikon: "BookOpen", boleh: (_i, u) => u.role === "dosen" || u.role === "kaprodi" },
    ],
  },
  {
    judul: "Perkuliahan",
    items: [
      { href: "/staf/krs", label: "KRS", ikon: "ClipboardCheck", boleh: ada("krs:A", "krs:U") },
      { href: "/staf/perwalian", label: "Monitoring Perwalian", ikon: "UsersRound", boleh: ada("krs:A") },
      { href: "/staf/nilai", label: "Nilai", ikon: "ClipboardList", boleh: ada("nilai:C", "nilai:A") },
      { href: "/staf/kelas", label: "Kelas & Jadwal", ikon: "CalendarDays", boleh: ada("jadwal:R", "jadwal:C") },
      { href: "/staf/status-mahasiswa", label: "Status & Cuti Mahasiswa", ikon: "UsersRound", boleh: ada("master:U") },
      { href: "/staf/tahun-akademik", label: "Tahun & Kalender Akademik", ikon: "CalendarRange", boleh: ada("master:U") },
    ],
  },
  {
    judul: "Master Data",
    items: [
      { href: "/staf/master/prodi", label: "Fakultas & Prodi", ikon: "Building2", boleh: ada("master:R") },
      { href: "/staf/master/mata-kuliah", label: "Kurikulum & Mata Kuliah", ikon: "Library", boleh: ada("master:R") },
      { href: "/staf/master/ruang", label: "Ruang", ikon: "DoorOpen", boleh: ada("master:R") },
      { href: "/staf/master/dosen", label: "Dosen", ikon: "UserRound", boleh: ada("master:R") },
      { href: "/staf/master/mahasiswa", label: "Mahasiswa", ikon: "GraduationCap", boleh: ada("master:R") },
      { href: "/staf/pddikti", label: "Ekspor PDDikti", ikon: "Download", boleh: ada("master:U") },
      { href: "/staf/master/aturan", label: "Skala Nilai & Batas SKS", ikon: "ScrollText", boleh: ada("master:R") },
    ],
  },
  {
    judul: "Informasi",
    items: [
      { href: "/staf/pengumuman", label: "Kelola Pengumuman", ikon: "Megaphone", boleh: ada("pengumuman:C") },
      { href: "/staf/surat", label: "Layanan Surat", ikon: "FileCheck2", boleh: ada("surat:A", "surat:U") },
      { href: "/staf/keringanan", label: "Keringanan UKT", ikon: "HandCoins", boleh: (i, u) => i.has("keringanan:A") && u.role !== "keuangan" },
    ],
  },
  {
    judul: "Administrasi",
    items: [
      { href: "/staf/pengguna", label: "Pengguna", ikon: "UserCog", boleh: ada("pengguna:R") },
      { href: "/staf/pengguna/izin", label: "Hak Akses Role", ikon: "ShieldCheck", boleh: ada("pengguna:R") },
      { href: "/staf/sso", label: "Client SSO", ikon: "Link2", boleh: ada("pengguna:R") },
      { href: "/staf/integrasi", label: "Log Integrasi", ikon: "ScrollText", boleh: ada("pengguna:R") },
      { href: "/staf/audit", label: "Audit Log", ikon: "FileText", boleh: ada("pengguna:R") },
      { href: "/staf/konfigurasi", label: "Konfigurasi Institusi", ikon: "Settings", boleh: ada("pengguna:U") },
    ],
  },
  {
    judul: "Akun",
    items: [{ href: "/staf/akun/password", label: "Ganti Password", ikon: "KeyRound", boleh: () => true }],
  },
];

/** Menu staf yang boleh dilihat role aktif; grup kosong disembunyikan. */
export async function getNavStaf(user: SessionUser, badge: Record<string, number> = {}): Promise<NavStaf[]> {
  const izin = await getIzinRole(user.role);
  return MENU.map((g) => ({
    judul: g.judul,
    items: g.items
      .filter((i) => i.boleh(izin, user))
      .map(({ href, label, ikon }) => ({ href, label, ikon, badge: badge[href] })),
  })).filter((g) => g.items.length > 0);
}

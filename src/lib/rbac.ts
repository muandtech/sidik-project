import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { catatAudit } from "@/lib/audit";
import { query } from "@/lib/db";
import { getSessionUser, type Role, type SessionUser } from "@/lib/session";

// RBAC (FR-ADM-02, PRD Bab 10). Izin per role × modul × aksi disimpan di tabel izin_role.

export const MODUL = {
  profil: "Dashboard & Profil",
  master: "Master Data Akademik",
  jadwal: "Jadwal Kuliah",
  krs: "KRS",
  nilai: "Nilai Resmi & KHS",
  tagihan: "Tagihan & Pembayaran",
  keringanan: "Keringanan UKT",
  pengumuman: "Pengumuman",
  surat: "Layanan Surat",
  laporan: "Laporan & Dashboard Eksekutif",
  pengguna: "Pengguna, Role, Client SSO, Audit Log",
} as const;
export type Modul = keyof typeof MODUL;

export const AKSI = { C: "Create", R: "Read", U: "Update", D: "Delete", A: "Approve" } as const;
export type Aksi = keyof typeof AKSI;

/** Seluruh izin satu role, mis. Set {"master:R", "master:C"}. Di-cache per request. */
export const getIzinRole = cache(async (role: Role) => {
  const rows = await query<{ modul: string; aksi: string }>("SELECT modul, aksi FROM izin_role WHERE role = ?", [role]);
  return new Set(rows.map((r) => `${r.modul}:${r.aksi}`));
});

export async function punyaIzin(user: Pick<SessionUser, "role">, modul: Modul, aksi: Aksi) {
  return (await getIzinRole(user.role)).has(`${modul}:${aksi}`);
}

/**
 * Wajib login dan memiliki izin; selain itu HTTP 403 dan tercatat di audit log.
 * Dipakai di halaman dan server action (server action dapat dipanggil langsung lewat POST).
 */
export async function requireIzin(modul: Modul, aksi: Aksi = "R") {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!(await punyaIzin(user, modul, aksi))) {
    await catatAudit(user.userId, "akses_ditolak", `${user.role} → ${modul}:${aksi}`);
    forbidden();
  }
  return user;
}

/** Wajib login dengan salah satu role aktif tertentu. */
export async function requireRole(...roles: Role[]) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!roles.includes(user.role)) {
    await catatAudit(user.userId, "akses_ditolak", `${user.role} → role ${roles.join("/")}`);
    forbidden();
  }
  return user;
}

import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, queryOne } from "@/lib/db";
import { introspeksi } from "@/lib/sidik";

// Session E-Learning (terpisah dari SIDIK). Identitas berasal dari SSO SIDIK; tidak ada password lokal.

export const SESSION_COOKIE = "el_session";
const MASA_JAM = 8;
const CEK_MENIT = 5;

export type Role = "mahasiswa" | "dosen" | "kaprodi" | "pimpinan" | "admin";
export type ElUser = { id: number; sidikUserId: number; username: string; nama: string; email: string; role: Role; prodi: string | null; sessionId: number };

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function buatSession(userId: number, sid: string | null, accessToken: string) {
  const token = randomBytes(32).toString("base64url");
  await db.execute(
    "INSERT INTO sessions (user_id, token_hash, sidik_sid, access_token, expires_at) VALUES (?, ?, ?, ?, NOW() + INTERVAL ? HOUR)",
    [userId, hash(token), sid, accessToken, MASA_JAM],
  );
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
}

export async function hapusSession() {
  const c = await cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (token) await db.execute("DELETE FROM sessions WHERE token_hash = ?", [hash(token)]);
  c.delete(SESSION_COOKIE);
}

/**
 * Pengguna aktif. Setiap beberapa menit access token SIDIK diintrospeksi: bila akun dinonaktifkan atau
 * session SIDIK sudah logout (token dicabut), session E-Learning ikut berakhir (FR-SSO-04/05).
 */
export const getUser = cache(async (): Promise<ElUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await queryOne<ElUser & { access_token: string | null; perlu_cek: number; token_hidup: number }>(
    `SELECT u.id, u.sidik_user_id AS sidikUserId, u.username, u.nama, u.email, u.role, u.prodi, s.id AS sessionId, s.access_token,
            s.dicek_at < NOW() - INTERVAL ? MINUTE AS perlu_cek, s.created_at > NOW() - INTERVAL 55 MINUTE AS token_hidup
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.status = 'aktif'`,
    [CEK_MENIT, hash(token)],
  );
  if (!s) return null;
  if (s.perlu_cek && s.token_hidup && s.access_token) {
    const aktif = await introspeksi(s.access_token).catch(() => true); // SIDIK tidak terjangkau → jangan memutus pengguna
    if (!aktif) {
      await db.execute("DELETE FROM sessions WHERE id = ?", [s.sessionId]);
      return null;
    }
    await db.execute("UPDATE sessions SET dicek_at = NOW() WHERE id = ?", [s.sessionId]);
  }
  return { id: s.id, sidikUserId: s.sidikUserId, username: s.username, nama: s.nama, email: s.email, role: s.role, prodi: s.prodi, sessionId: s.sessionId };
});

export async function requireUser(...roles: Role[]) {
  const user = await getUser();
  if (!user) redirect("/login");
  if (roles.length && !roles.includes(user.role)) redirect("/");
  return user;
}

export const LABEL_ROLE: Record<Role, string> = { mahasiswa: "Mahasiswa", dosen: "Dosen", kaprodi: "Kaprodi", pimpinan: "Pimpinan", admin: "Admin E-Learning" };

/**
 * Role SIDIK → role E-Learning (PRD Bab 3.5 & 17). Superadmin SIDIK menjadi Admin E-Learning.
 * BAAK dan Admin Keuangan tidak menggunakan E-Learning → null (login ditolak).
 */
export function petakanRole(role: string, roles: string[]): Role | null {
  if (roles.includes("superadmin")) return "admin";
  if (role === "kaprodi" || role === "dosen" || role === "pimpinan" || role === "mahasiswa") return role;
  for (const r of ["kaprodi", "dosen", "pimpinan"] as const) if (roles.includes(r)) return r;
  return null;
}

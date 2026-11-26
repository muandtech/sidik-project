"use server";

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { catatAudit as audit } from "@/lib/audit";
import { db, queryOne } from "@/lib/db";
import { CAPTCHA_COOKIE, verifyCaptcha } from "@/lib/captcha";
import { getPengaturan } from "@/lib/konfigurasi";
import { logoutSso } from "@/lib/oidc";
import { createSession, deleteSession, getSessionUser, homeFor, type Role } from "@/lib/session";

export type LoginState = {
  message?: string;
  errors?: { identifier?: string; password?: string; captcha?: string };
  identifier?: string;
  /** Berubah setiap percobaan gagal agar gambar CAPTCHA dimuat ulang. */
  attempt?: number;
};

// Hash acak untuk akun yang tidak ditemukan, supaya waktu respons tetap setara (mencegah enumerasi akun).
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= bcrypt.hash(randomBytes(16).toString("hex"), 10);
  return dummyHash;
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const captcha = String(formData.get("captcha") ?? "").trim();
  const remember = formData.get("remember") === "on";

  const errors: LoginState["errors"] = {};
  if (!identifier) errors.identifier = "NIM / Username wajib diisi.";
  if (!password) errors.password = "Password wajib diisi.";
  if (!captcha) errors.captcha = "Kode CAPTCHA wajib diisi.";
  if (Object.keys(errors).length > 0) {
    return { errors, identifier, attempt: Date.now() };
  }

  // CAPTCHA hanya berlaku untuk satu kali percobaan.
  const cookieStore = await cookies();
  const captchaToken = cookieStore.get(CAPTCHA_COOKIE)?.value;
  cookieStore.delete(CAPTCHA_COOKIE);
  if (!verifyCaptcha(captcha, captchaToken)) {
    return {
      errors: { captcha: "Kode CAPTCHA tidak sesuai atau sudah kedaluwarsa. Silakan coba lagi." },
      identifier,
      attempt: Date.now(),
    };
  }

  const user = await queryOne<{
    id: number;
    password_hash: string;
    role: Role;
    status: string;
    gagal_login: number;
    terkunci_menit: number | null;
  }>(
    `SELECT id, password_hash, role, status, gagal_login,
            IF(terkunci_sampai > NOW(), CEIL(TIMESTAMPDIFF(SECOND, NOW(), terkunci_sampai) / 60), NULL) AS terkunci_menit
       FROM users WHERE username = ? OR email = ? LIMIT 1`,
    [identifier, identifier.toLowerCase()],
  );
  const passwordValid = await bcrypt.compare(password, user?.password_hash ?? (await getDummyHash()));

  // FR-POR-13: akun dikunci sementara setelah beberapa kali gagal; selama terkunci password tidak diperiksa.
  if (user?.terkunci_menit) {
    await audit(user.id, "login_gagal", "akun terkunci sementara");
    return {
      message: `Akun dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${user.terkunci_menit} menit.`,
      identifier,
      attempt: Date.now(),
    };
  }

  if (!user || !passwordValid) {
    if (user) {
      const pengaturan = await getPengaturan();
      const maks = Number(pengaturan.login_maks_gagal) || 5;
      const menit = Number(pengaturan.login_kunci_menit) || 15;
      const gagal = user.gagal_login + 1;
      if (gagal >= maks) {
        await db.execute(
          "UPDATE users SET gagal_login = 0, terkunci_sampai = NOW() + INTERVAL ? MINUTE WHERE id = ?",
          [menit, user.id],
        );
        await audit(user.id, "akun_terkunci", `${gagal} kali gagal login`);
        return {
          message: `Password salah ${gagal} kali. Akun dikunci sementara selama ${menit} menit.`,
          identifier,
          attempt: Date.now(),
        };
      }
      await db.execute("UPDATE users SET gagal_login = ? WHERE id = ?", [gagal, user.id]);
    }
    await audit(user?.id ?? null, "login_gagal", `identifier: ${identifier.slice(0, 60)}`);
    return { message: "NIM/Username atau password salah.", identifier, attempt: Date.now() };
  }
  if (user.status !== "aktif") {
    await audit(user.id, "login_gagal", "akun nonaktif");
    const { unit_layanan_akun } = await getPengaturan();
    return {
      message: `Akun Anda tidak aktif. Silakan hubungi ${unit_layanan_akun ?? "admin"}.`,
      identifier,
      attempt: Date.now(),
    };
  }

  await createSession(user.id, remember);
  await db.execute("UPDATE users SET last_login = NOW(), gagal_login = 0, terkunci_sampai = NULL WHERE id = ?", [user.id]);
  await audit(user.id, "login_sukses");

  // Kembali ke tujuan internal (mis. /oauth/authorize saat login SSO dari E-Learning).
  const next = String(formData.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : homeFor(user.role));
}

export async function logout() {
  const user = await getSessionUser();
  // Single logout (FR-SSO-04): token E-Learning dari session ini dicabut dan client diberi tahu.
  if (user) await logoutSso(user.userId, user.sessionId);
  await deleteSession();
  if (user) await audit(user.userId, "logout");
  redirect("/login");
}

/** Berpindah role aktif (FR-ADM-02); hanya ke role yang memang dimiliki pengguna. */
export async function gantiRole(formData: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const role = String(formData.get("role") ?? "") as Role;
  if (!user.roles.includes(role)) throw new Error("Role tidak dimiliki.");
  await db.execute("UPDATE sessions SET peran_aktif = ? WHERE id = ?", [role, user.sessionId]);
  await audit(user.userId, "ganti_role", `${user.role} → ${role}`);
  // Layout (header & menu) ikut dirender ulang meskipun tujuan redirect sama dengan halaman saat ini.
  refresh();
  redirect(homeFor(role));
}

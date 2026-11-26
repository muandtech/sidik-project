"use server";

import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { catatAudit } from "@/lib/audit";
import { db, queryOne, withTransaction } from "@/lib/db";
import { kirimEmail, smtpAktif, urlAplikasi } from "@/lib/email";
import { getPengaturan } from "@/lib/konfigurasi";
import { getSessionUser, hapusSemuaSession } from "@/lib/session";

export type PasswordState = { error?: string; sukses?: string; /** Hanya development tanpa SMTP. */ tautanDev?: string };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Kebijakan password (SD-S2-04): minimal N karakter, kombinasi huruf dan angka. */
async function cekKebijakan(password: string, konfirmasi: string) {
  const min = Number((await getPengaturan()).password_min_panjang) || 8;
  if (password.length < min) return `Password minimal ${min} karakter.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Password harus kombinasi huruf dan angka.";
  if (password.length > 72) return "Password maksimal 72 karakter.";
  if (password !== konfirmasi) return "Konfirmasi password tidak sama.";
  return null;
}

/** FR-POR-09: kirim tautan reset ke email terdaftar. Pesan selalu sama agar keberadaan akun tidak terungkap. */
export async function mintaResetPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const identifier = String(formData.get("identifier") ?? "").trim();
  if (!identifier) return { error: "Isi NIM/NIDN, username, atau email terdaftar." };

  const pesan = "Bila akun terdaftar dan aktif, tautan reset password telah dikirim ke email akun tersebut. Periksa juga folder spam.";
  const user = await queryOne<{ id: number; email: string; status: string }>(
    "SELECT id, email, status FROM users WHERE username = ? OR email = ? LIMIT 1",
    [identifier, identifier.toLowerCase()],
  );
  if (!user || user.status !== "aktif") {
    await catatAudit(user?.id ?? null, "reset_password_diminta", `tidak dikirim · ${identifier.slice(0, 60)}`);
    return { sukses: pesan };
  }

  // Batasi permintaan: maksimal 3 tautan aktif dalam 30 menit terakhir.
  const baru = await queryOne<{ n: number }>(
    "SELECT COUNT(*) AS n FROM reset_password WHERE user_id = ? AND created_at > NOW() - INTERVAL 30 MINUTE",
    [user.id],
  );
  if (Number(baru?.n ?? 0) >= 3) return { sukses: pesan };

  const menit = Number((await getPengaturan()).reset_password_menit) || 30;
  const token = randomBytes(32).toString("base64url");
  await db.execute("INSERT INTO reset_password (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)", [
    user.id,
    hash(token),
    menit,
  ]);
  const tautan = urlAplikasi(`/reset-password?token=${token}`);
  const { nama_aplikasi, nama_institusi } = await getPengaturan();
  await kirimEmail({
    ke: user.email,
    subjek: `Reset Password ${nama_aplikasi}`,
    teks: `Kami menerima permintaan reset password akun ${nama_aplikasi} ${nama_institusi}.\n\nBuka tautan berikut dalam ${menit} menit untuk membuat password baru:\n${tautan}\n\nAbaikan email ini bila Anda tidak meminta reset password.`,
  });
  await catatAudit(user.id, "reset_password_diminta", "tautan dikirim");

  // Tanpa SMTP di development, tautan ditampilkan langsung agar alur dapat diuji.
  return process.env.NODE_ENV !== "production" && !smtpAktif() ? { sukses: pesan, tautanDev: tautan } : { sukses: pesan };
}

/** Menyetel password baru dari tautan reset (sekali pakai, kedaluwarsa); seluruh session lama diakhiri. */
export async function resetPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const salah = await cekKebijakan(password, String(formData.get("konfirmasi") ?? ""));
  if (salah) return { error: salah };

  const hasil = await withTransaction(async (conn) => {
    const [[row]] = await conn.query<import("mysql2").RowDataPacket[]>(
      `SELECT id, user_id FROM reset_password
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [hash(token)],
    );
    if (!row) return null;
    await conn.execute("UPDATE reset_password SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [row.user_id]);
    await conn.execute(
      `UPDATE users SET password_hash = ?, password_diubah_at = NOW(), gagal_login = 0, terkunci_sampai = NULL WHERE id = ?`,
      [await bcrypt.hash(password, 10), row.user_id],
    );
    return row.user_id as number;
  });
  if (!hasil) return { error: "Tautan reset tidak valid, sudah dipakai, atau sudah kedaluwarsa. Minta tautan baru." };

  await hapusSemuaSession(hasil);
  await catatAudit(hasil, "reset_password", "password diganti lewat tautan reset");
  return { sukses: "Password berhasil diganti. Silakan login dengan password baru." };
}

/** FR-POR-10: ganti password dengan validasi password lama; session di perangkat lain diakhiri. */
export async function gantiPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await getSessionUser();
  if (!user) return { error: "Session berakhir. Silakan login kembali." };

  const lama = String(formData.get("lama") ?? "");
  const baru = String(formData.get("password") ?? "");
  const row = await queryOne<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", [user.userId]);
  if (!row || !(await bcrypt.compare(lama, row.password_hash))) return { error: "Password lama salah." };
  if (lama === baru) return { error: "Password baru harus berbeda dari password lama." };
  const salah = await cekKebijakan(baru, String(formData.get("konfirmasi") ?? ""));
  if (salah) return { error: salah };

  await db.execute("UPDATE users SET password_hash = ?, password_diubah_at = NOW() WHERE id = ?", [
    await bcrypt.hash(baru, 10),
    user.userId,
  ]);
  await hapusSemuaSession(user.userId, user.sessionId);
  await catatAudit(user.userId, "ganti_password");
  return { sukses: "Password berhasil diganti. Session di perangkat lain telah diakhiri." };
}

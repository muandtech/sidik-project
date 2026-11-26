"use server";

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { GagalAksi, idDari, jalankan, teks, wajib, type AksiState } from "@/lib/aksi";
import { catatAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { catatEvent } from "@/lib/integrasi";
import { AKSI, MODUL, requireIzin } from "@/lib/rbac";
import { ROLES, type Role } from "@/lib/session";

function bacaRoles(formData: FormData) {
  return formData.getAll("roles").map(String).filter((r): r is Role => (ROLES as readonly string[]).includes(r));
}

/** Membuat akun staf (BAAK, Keuangan, Pimpinan, Superadmin) dengan password sementara (FR-ADM-01). */
export async function tambahPengguna(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "C");
  return jalankan(async () => {
    const username = wajib(formData, "username", "Username", 50);
    if (!/^[A-Za-z0-9._-]{3,50}$/.test(username)) throw new GagalAksi("Username 3–50 karakter: huruf, angka, titik, minus, garis bawah.");
    const email = wajib(formData, "email", "Email", 120).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new GagalAksi("Email tidak valid.");
    const nama = wajib(formData, "nama", "Nama", 120);
    const roles = bacaRoles(formData);
    const utama = teks(formData, "role") as Role;
    if (!(ROLES as readonly string[]).includes(utama) || utama === "mahasiswa" || utama === "dosen") {
      throw new GagalAksi("Role utama akun staf harus BAAK, Keuangan, Pimpinan, Kaprodi, atau Superadmin. Mahasiswa & dosen dibuat dari Master Data.");
    }
    const sementara = `${randomBytes(4).toString("hex")}A1`;
    return withTransaction(async (conn) => {
      const [hasil] = await conn.execute<ResultSetHeader>(
        "INSERT INTO users (username, email, password_hash, role, nama) VALUES (?, ?, ?, ?, ?)",
        [username, email, await bcrypt.hash(sementara, 10), utama, nama],
      );
      for (const r of roles.filter((r) => r !== utama)) {
        await conn.execute("INSERT INTO user_role (user_id, role) VALUES (?, ?)", [hasil.insertId, r]);
      }
      await catatAudit(user.userId, "pengguna_tambah", `${username} (${utama})`, conn, { baru: { username, email, nama, utama, roles } });
      return `Akun ${username} dibuat. Sampaikan password sementara: ${sementara}`;
    });
  });
}

/** Mengubah role utama, role tambahan, nama, dan email (FR-ADM-02). */
export async function ubahPengguna(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const nama = teks(formData, "nama", 120) || null;
    const email = wajib(formData, "email", "Email", 120).toLowerCase();
    const utama = teks(formData, "role") as Role;
    if (!(ROLES as readonly string[]).includes(utama)) throw new GagalAksi("Role utama tidak valid.");
    const roles = bacaRoles(formData).filter((r) => r !== utama);
    if (id === user.userId && utama !== "superadmin" && !roles.includes("superadmin")) {
      throw new GagalAksi("Anda tidak dapat mencabut role Superadmin dari akun sendiri.");
    }
    return withTransaction(async (conn) => {
      const [[lama]] = await conn.query<RowDataPacket[]>(
        "SELECT u.username, u.email, u.nama, u.role, (SELECT GROUP_CONCAT(role) FROM user_role WHERE user_id = u.id) AS tambahan FROM users u WHERE u.id = ? FOR UPDATE",
        [id],
      );
      if (!lama) throw new GagalAksi("Pengguna tidak ditemukan.");
      if ((lama.role === "mahasiswa") !== (utama === "mahasiswa")) throw new GagalAksi("Role utama mahasiswa tidak dapat diubah ke role lain (dan sebaliknya).");
      await conn.execute("UPDATE users SET nama = ?, email = ?, role = ? WHERE id = ?", [nama, email, utama, id]);
      await conn.execute("DELETE FROM user_role WHERE user_id = ?", [id]);
      for (const r of roles) await conn.execute("INSERT INTO user_role (user_id, role) VALUES (?, ?)", [id, r]);
      // Role aktif di session yang tidak lagi dimiliki dikembalikan ke role utama.
      await conn.query("UPDATE sessions SET peran_aktif = NULL WHERE user_id = ? AND peran_aktif NOT IN (?)", [id, [utama, ...roles]]);
      await catatAudit(user.userId, "pengguna_ubah", lama.username, conn, { lama, baru: { nama, email, utama, roles } });
      return "Pengguna diperbarui.";
    });
  });
}

/** Menonaktifkan/mengaktifkan akun; nonaktif mengakhiri session dan mencabut akses E-Learning (FR-SSO-05). */
export async function ubahStatusPengguna(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const aktif = formData.get("aktif") === "1";
    if (id === user.userId && !aktif) throw new GagalAksi("Anda tidak dapat menonaktifkan akun sendiri.");
    return withTransaction(async (conn) => {
      const [hasil] = await conn.execute<ResultSetHeader>("UPDATE users SET status = ? WHERE id = ?", [aktif ? "aktif" : "nonaktif", id]);
      if (hasil.affectedRows === 0) throw new GagalAksi("Pengguna tidak ditemukan.");
      if (!aktif) {
        await conn.execute("DELETE FROM sessions WHERE user_id = ?", [id]);
        await conn.execute("UPDATE oauth_token SET dicabut_at = NOW() WHERE user_id = ? AND dicabut_at IS NULL", [id]);
        await catatEvent(conn, "user.dinonaktifkan", { user_id: id });
      }
      await catatAudit(user.userId, "pengguna_status", `user #${id} → ${aktif ? "aktif" : "nonaktif"}`, conn);
      return aktif ? "Akun diaktifkan." : "Akun dinonaktifkan; seluruh session dan akses E-Learning dicabut.";
    });
  });
}

/** Reset password oleh Superadmin: password sementara acak, session lama diakhiri (FR-ADM-01). */
export async function resetPasswordPengguna(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const sementara = `${randomBytes(4).toString("hex")}A1`;
    return withTransaction(async (conn) => {
      const [[u]] = await conn.query<RowDataPacket[]>("SELECT username FROM users WHERE id = ?", [id]);
      if (!u) throw new GagalAksi("Pengguna tidak ditemukan.");
      await conn.execute(
        "UPDATE users SET password_hash = ?, password_diubah_at = NULL, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?",
        [await bcrypt.hash(sementara, 10), id],
      );
      await conn.execute("DELETE FROM sessions WHERE user_id = ?", [id]);
      await catatAudit(user.userId, "pengguna_reset_password", u.username, conn);
      return `Password ${u.username} direset. Password sementara: ${sementara}`;
    });
  });
}

/** Menyimpan matriks izin role × modul × aksi (FR-ADM-02). Izin Superadmin atas modul pengguna tidak dapat dicabut. */
export async function simpanIzin(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    const baris: [Role, string, string][] = [];
    for (const v of formData.getAll("izin").map(String)) {
      const [role, modul, aksi] = v.split(":");
      if ((ROLES as readonly string[]).includes(role) && modul in MODUL && aksi in AKSI) baris.push([role as Role, modul, aksi]);
    }
    for (const a of ["C", "R", "U", "D"]) {
      if (!baris.some(([r, m, x]) => r === "superadmin" && m === "pengguna" && x === a)) baris.push(["superadmin", "pengguna", a]);
    }
    return withTransaction(async (conn) => {
      const [lama] = await conn.query<RowDataPacket[]>("SELECT role, modul, aksi FROM izin_role");
      await conn.query("DELETE FROM izin_role");
      await conn.query("INSERT INTO izin_role (role, modul, aksi) VALUES ?", [baris]);
      await catatAudit(user.userId, "izin_ubah", `${baris.length} izin`, conn, {
        lama: lama.map((r) => `${r.role}:${r.modul}:${r.aksi}`),
        baru: baris.map((b) => b.join(":")),
      });
      return "Hak akses disimpan dan langsung berlaku.";
    });
  });
}

/** Konfigurasi institusi (FR-ADM-04): hanya kunci yang sudah ada di tabel pengaturan yang dapat diubah. */
export async function simpanKonfigurasi(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    return withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>("SELECT kunci, nilai FROM pengaturan");
      const ubah: Record<string, { lama: string; baru: string }> = {};
      for (const r of rows) {
        const v = formData.get(`p_${r.kunci}`);
        if (v === null) continue;
        const baru = String(v).trim().slice(0, 5000);
        if (baru !== r.nilai) {
          await conn.execute("UPDATE pengaturan SET nilai = ? WHERE kunci = ?", [baru, r.kunci]);
          ubah[r.kunci] = { lama: r.nilai, baru };
        }
      }
      if (Object.keys(ubah).length === 0) return "Tidak ada perubahan.";
      await catatAudit(user.userId, "konfigurasi_ubah", Object.keys(ubah).join(", ").slice(0, 255), conn, {
        lama: Object.fromEntries(Object.entries(ubah).map(([k, v]) => [k, v.lama])),
        baru: Object.fromEntries(Object.entries(ubah).map(([k, v]) => [k, v.baru])),
      });
      return `${Object.keys(ubah).length} pengaturan disimpan.`;
    });
  });
}

function bacaUri(formData: FormData, key: string, wajibAda: boolean) {
  const daftar = String(formData.get(key) ?? "").split(/\r?\n/).map((u) => u.trim()).filter(Boolean);
  if (wajibAda && daftar.length === 0) throw new GagalAksi("Minimal satu redirect URI.");
  for (const u of daftar) {
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      throw new GagalAksi(`URI tidak valid: ${u}`);
    }
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      throw new GagalAksi(`URI harus https (kecuali localhost): ${u}`);
    }
    if (url.hash) throw new GagalAksi(`URI tidak boleh mengandung fragment (#): ${u}`);
  }
  return daftar.join("\n");
}

const SCOPE_SERVICE = ["kelas:read", "peserta:read", "nilai:write", "presensi:write"];

/** Registrasi/ubah client SSO & service (FR-SSO-02, FR-API-05). Secret baru hanya ditampilkan sekali. */
export async function simpanClientSso(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const id = Number(formData.get("id")) || null;
  const user = await requireIzin("pengguna", id ? "U" : "C");
  return jalankan(async () => {
    const clientId = wajib(formData, "client_id", "Client ID", 60);
    if (!/^[a-z0-9-]{3,60}$/.test(clientId)) throw new GagalAksi("Client ID: huruf kecil, angka, dan minus (3–60).");
    const nama = wajib(formData, "nama", "Nama aplikasi", 120);
    const redirect = bacaUri(formData, "redirect_uris", true);
    const postLogout = bacaUri(formData, "post_logout_uris", false) || null;
    const backchannel = bacaUri(formData, "backchannel_logout_uri", false).split("\n")[0] || null;
    const webhook = bacaUri(formData, "webhook_url", false).split("\n")[0] || null;
    const scopeService = formData.getAll("service_scope").map(String).filter((s) => SCOPE_SERVICE.includes(s)).join(" ") || null;
    const confidential = formData.get("confidential") === "1";
    const gantiSecret = formData.get("ganti_secret") === "1";
    const { createHash } = await import("node:crypto");
    const secret = `${randomBytes(24).toString("base64url")}`;
    const secretHash = createHash("sha256").update(secret).digest("hex");

    return withTransaction(async (conn) => {
      const data = { client_id: clientId, nama, redirect_uris: redirect, post_logout_uris: postLogout, backchannel_logout_uri: backchannel, webhook_url: webhook, service_scope: scopeService };
      if (id) {
        const [[lama]] = await conn.query<RowDataPacket[]>("SELECT * FROM oauth_client WHERE id = ?", [id]);
        if (!lama) throw new GagalAksi("Client tidak ditemukan.");
        const kolom = Object.keys(data);
        await conn.execute(`UPDATE oauth_client SET ${kolom.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, [...Object.values(data), id]);
        if (!confidential) await conn.execute("UPDATE oauth_client SET secret_hash = NULL WHERE id = ?", [id]);
        else if (gantiSecret || !lama.secret_hash) await conn.execute("UPDATE oauth_client SET secret_hash = ? WHERE id = ?", [secretHash, id]);
        const lamaAman = { ...lama, secret_hash: undefined };
        await catatAudit(user.userId, "sso_client_ubah", clientId, conn, { lama: lamaAman, baru: data });
        return confidential && (gantiSecret || !lama.secret_hash)
          ? `Client diperbarui. Client secret BARU (simpan sekarang, tidak ditampilkan lagi): ${secret}`
          : "Client diperbarui.";
      }
      const kolom = [...Object.keys(data), "secret_hash"];
      await conn.execute(`INSERT INTO oauth_client (${kolom.join(", ")}) VALUES (${kolom.map(() => "?").join(", ")})`, [
        ...Object.values(data),
        confidential ? secretHash : null,
      ]);
      await catatAudit(user.userId, "sso_client_tambah", clientId, conn, { baru: data });
      return confidential ? `Client terdaftar. Client secret (simpan sekarang, tidak ditampilkan lagi): ${secret}` : "Client publik terdaftar (tanpa secret, wajib PKCE).";
    });
  });
}

export async function ubahStatusClientSso(_prev: AksiState, formData: FormData): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    const id = idDari(formData);
    const aktif = formData.get("aktif") === "1" ? 1 : 0;
    return withTransaction(async (conn) => {
      const [[c]] = await conn.query<RowDataPacket[]>("SELECT client_id FROM oauth_client WHERE id = ?", [id]);
      if (!c) throw new GagalAksi("Client tidak ditemukan.");
      await conn.execute("UPDATE oauth_client SET aktif = ? WHERE id = ?", [aktif, id]);
      if (!aktif) await conn.execute("UPDATE oauth_token SET dicabut_at = NOW() WHERE client_id = ? AND dicabut_at IS NULL", [c.client_id]);
      await catatAudit(user.userId, "sso_client_status", `${c.client_id} → ${aktif ? "aktif" : "nonaktif"}`, conn);
      return aktif ? "Client diaktifkan." : "Client dinonaktifkan dan seluruh tokennya dicabut.";
    });
  });
}

/** FR-API-06: mengantrekan ulang event webhook yang gagal. */
export async function ulangiEvent(): Promise<AksiState> {
  const user = await requireIzin("pengguna", "U");
  return jalankan(async () => {
    return withTransaction(async (conn) => {
      const [hasil] = await conn.execute<ResultSetHeader>(
        "UPDATE integration_event SET status = 'menunggu', percobaan = 0, kirim_berikutnya = NOW() WHERE status = 'gagal'",
      );
      await catatAudit(user.userId, "integrasi_ulang", `${hasil.affectedRows} event`, conn);
      const { kirimEventTertunda } = await import("@/lib/webhook");
      const { after } = await import("next/server");
      after(() => kirimEventTertunda().catch(() => {}));
      return `${hasil.affectedRows} event diantrekan ulang.`;
    });
  });
}

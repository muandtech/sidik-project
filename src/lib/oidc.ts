import "server-only";
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign, timingSafeEqual } from "node:crypto";
import { db, query, queryOne } from "@/lib/db";
import { urlAplikasi } from "@/lib/email";
import { ROLES, type Role } from "@/lib/session";

// SIDIK sebagai Identity Provider OAuth2/OIDC (FR-SSO-01..05) dan penerbit token service (FR-API-05).

export const ISSUER = () => urlAplikasi("");
export const MASA = { code: 60, access: 3600, refresh: 30 * 24 * 3600, service: 3600, id: 3600 } as const;

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
export const acak = (n = 32) => randomBytes(n).toString("base64url");

export type Client = {
  id: number;
  client_id: string;
  nama: string;
  secret_hash: string | null;
  redirect_uris: string;
  post_logout_uris: string | null;
  backchannel_logout_uri: string | null;
  scope: string;
  service_scope: string | null;
  webhook_url: string | null;
  aktif: number;
};

export function getClient(clientId: string) {
  return queryOne<Client>("SELECT * FROM oauth_client WHERE client_id = ? AND aktif = 1", [clientId]);
}

export const daftarUri = (teks: string | null) => (teks ?? "").split(/\r?\n/).map((u) => u.trim()).filter(Boolean);

/** Membandingkan client secret dengan hash secara waktu-konstan. */
export function cocokSecret(client: Client, secret: string | null) {
  if (!client.secret_hash || !secret) return false;
  const a = Buffer.from(client.secret_hash, "hex");
  const b = Buffer.from(sha256(secret), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Autentikasi client dari header Basic atau body (client_secret_basic / client_secret_post). */
export function bacaKredensialClient(req: Request, form: URLSearchParams) {
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const [id, secret] = Buffer.from(auth.slice(6), "base64").toString().split(":");
    return { clientId: decodeURIComponent(id ?? ""), secret: decodeURIComponent(secret ?? "") };
  }
  return { clientId: form.get("client_id") ?? "", secret: form.get("client_secret") };
}

/** Kunci RSA aktif untuk tanda tangan ID token; dibuat otomatis sekali. */
async function getKunci() {
  let k = await queryOne<{ kid: string; private_pem: string; public_jwk: string }>(
    "SELECT kid, private_pem, public_jwk FROM oauth_kunci WHERE aktif = 1 ORDER BY created_at DESC LIMIT 1",
  );
  if (!k) {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const kid = acak(12);
    const jwk = { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" };
    await db.execute("INSERT INTO oauth_kunci (kid, private_pem, public_jwk) VALUES (?, ?, ?)", [
      kid,
      privateKey.export({ format: "pem", type: "pkcs8" }),
      JSON.stringify(jwk),
    ]);
    k = { kid, private_pem: String(privateKey.export({ format: "pem", type: "pkcs8" })), public_jwk: JSON.stringify(jwk) };
  }
  return k;
}

export async function getJwks() {
  await getKunci();
  const rows = await query<{ public_jwk: string }>("SELECT public_jwk FROM oauth_kunci WHERE aktif = 1");
  return { keys: rows.map((r) => JSON.parse(r.public_jwk)) };
}

/** JWT RS256. */
export async function tandaTanganJwt(payload: Record<string, unknown>, typ = "JWT") {
  const k = await getKunci();
  const header = b64url(JSON.stringify({ alg: "RS256", typ, kid: k.kid }));
  const body = b64url(JSON.stringify(payload));
  const sig = sign("RSA-SHA256", Buffer.from(`${header}.${body}`), createPrivateKey(k.private_pem));
  return `${header}.${body}.${b64url(sig)}`;
}

/** Validasi PKCE S256 (FR-SSO-01 Authorization Code + PKCE). */
export function cekPkce(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  return b64url(createHash("sha256").update(verifier).digest()) === challenge;
}

export type Identitas = {
  sub: string;
  name: string;
  email: string;
  preferred_username: string;
  nomor_induk: string;
  role: Role;
  roles: Role[];
  nim?: string;
  nidn?: string;
  prodi?: string | null;
};

/** Identitas minimum untuk ID token & userinfo: user id, NIM/NIDN, nama, email, role (FR-SSO-03). */
export async function getIdentitas(userId: number): Promise<Identitas | null> {
  const u = await queryOne<{
    id: number;
    username: string;
    email: string;
    role: Role;
    nama: string;
    nim: string | null;
    nidn: string | null;
    prodi: string | null;
    tambahan: string | null;
    status: string;
  }>(
    `SELECT u.id, u.username, u.email, u.role, COALESCE(m.nama, d.nama, u.nama, u.username) AS nama, m.nim, d.nidn,
            COALESCE(pm.kode, pd.kode) AS prodi, u.status,
            (SELECT GROUP_CONCAT(role) FROM user_role WHERE user_id = u.id) AS tambahan
       FROM users u
       LEFT JOIN mahasiswa m ON m.user_id = u.id LEFT JOIN prodi pm ON pm.id = m.prodi_id
       LEFT JOIN dosen d ON d.user_id = u.id LEFT JOIN prodi pd ON pd.id = d.prodi_id
      WHERE u.id = ?`,
    [userId],
  );
  if (!u || u.status !== "aktif") return null;
  const roles = ROLES.filter((r) => r === u.role || (u.tambahan ?? "").split(",").includes(r));
  return {
    sub: String(u.id),
    name: u.nama,
    email: u.email,
    preferred_username: u.username,
    nomor_induk: u.nim ?? u.nidn ?? u.username,
    role: u.role,
    roles,
    ...(u.nim ? { nim: u.nim } : {}),
    ...(u.nidn ? { nidn: u.nidn } : {}),
    prodi: u.prodi,
  };
}

/** Menerbitkan token akses/refresh opak (disimpan hash-nya) sehingga dapat dicabut (FR-SSO-05). */
export async function terbitkanToken(opsi: {
  jenis: "access" | "refresh";
  clientId: string;
  userId: number | null;
  sessionId: number | null;
  scope: string;
  detik: number;
}) {
  const token = acak(32);
  await db.execute(
    `INSERT INTO oauth_token (token_hash, jenis, client_id, user_id, session_id, scope, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? SECOND)`,
    [sha256(token), opsi.jenis, opsi.clientId, opsi.userId, opsi.sessionId, opsi.scope, opsi.detik],
  );
  return token;
}

export type TokenAktif = { client_id: string; user_id: number | null; session_id: number | null; scope: string; exp: number };

/** Token valid: belum kedaluwarsa, belum dicabut, dan (untuk token pengguna) akun masih aktif. */
export function cekToken(token: string, jenis: "access" | "refresh" = "access") {
  return queryOne<TokenAktif>(
    `SELECT t.client_id, t.user_id, t.session_id, t.scope, UNIX_TIMESTAMP(t.expires_at) AS exp
       FROM oauth_token t LEFT JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ? AND t.jenis = ? AND t.dicabut_at IS NULL AND t.expires_at > NOW()
        AND (t.user_id IS NULL OR u.status = 'aktif')`,
    [sha256(token), jenis],
  );
}

export function bearer(req: Request) {
  const h = req.headers.get("authorization");
  return h?.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

/**
 * Single logout (FR-SSO-04): cabut token sesi tersebut dan kirim logout_token (back-channel)
 * ke setiap client yang memiliki token dari sesi itu.
 */
export async function logoutSso(userId: number, sessionId: number | null) {
  const clients = await query<{ client_id: string; backchannel_logout_uri: string | null }>(
    `SELECT DISTINCT c.client_id, c.backchannel_logout_uri FROM oauth_token t JOIN oauth_client c ON c.client_id = t.client_id
      WHERE t.user_id = ? AND t.dicabut_at IS NULL ${sessionId ? "AND t.session_id = ?" : ""}`,
    sessionId ? [userId, sessionId] : [userId],
  );
  await db.execute(
    `UPDATE oauth_token SET dicabut_at = NOW() WHERE user_id = ? AND dicabut_at IS NULL ${sessionId ? "AND session_id = ?" : ""}`,
    sessionId ? [userId, sessionId] : [userId],
  );
  await Promise.all(
    clients
      .filter((c) => c.backchannel_logout_uri)
      .map(async (c) => {
        const logoutToken = await tandaTanganJwt(
          {
            iss: ISSUER(),
            aud: c.client_id,
            iat: Math.floor(Date.now() / 1000),
            jti: acak(16),
            sub: String(userId),
            ...(sessionId ? { sid: String(sessionId) } : {}),
            events: { "http://schemas.openid.net/event/backchannel-logout": {} },
          },
          "logout+jwt",
        );
        await fetch(c.backchannel_logout_uri!, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ logout_token: logoutToken }),
          signal: AbortSignal.timeout(5000),
        }).catch(() => {});
      }),
  );
}

import "server-only";
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";

// Klien SIDIK: login SSO OIDC (FR-EL-15) dan Integration API (client_credentials, FR-API-05).

export const SIDIK_URL = () => (process.env.SIDIK_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const APP_URL = () => (process.env.APP_URL ?? "http://localhost:3001").replace(/\/$/, "");
const CLIENT_ID = () => process.env.ELEARNING_CLIENT_ID ?? "elearning";
const CLIENT_SECRET = () => process.env.ELEARNING_CLIENT_SECRET ?? "";
export const REDIRECT_URI = () => `${APP_URL()}/auth/callback`;

const b64url = (b: Buffer) => b.toString("base64url");
export const acak = (n = 32) => b64url(randomBytes(n));
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function basicAuth() {
  return `Basic ${Buffer.from(`${encodeURIComponent(CLIENT_ID())}:${encodeURIComponent(CLIENT_SECRET())}`).toString("base64")}`;
}

/** URL authorize SIDIK dengan PKCE S256. */
export function urlAuthorize(state: string, verifier: string, nonce: string, prompt?: string) {
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const q = new URLSearchParams({
    client_id: CLIENT_ID(),
    redirect_uri: REDIRECT_URI(),
    response_type: "code",
    scope: "openid profile email role",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(prompt ? { prompt } : {}),
  });
  return `${SIDIK_URL()}/oauth/authorize?${q}`;
}

export function urlLogoutSidik() {
  return `${SIDIK_URL()}/oauth/logout?${new URLSearchParams({ client_id: CLIENT_ID(), post_logout_redirect_uri: `${APP_URL()}/` })}`;
}

type Jwk = import("node:crypto").JsonWebKey & { kid: string };
let jwksCache: { keys: Jwk[]; at: number } | null = null;
async function getJwks(paksa = false) {
  if (!jwksCache || paksa || Date.now() - jwksCache.at > 3600_000) {
    const res = await fetch(`${SIDIK_URL()}/oauth/jwks`, { signal: AbortSignal.timeout(8000) });
    jwksCache = { keys: (await res.json()).keys, at: Date.now() };
  }
  return jwksCache.keys;
}

/** Memverifikasi JWT RS256 dari SIDIK: tanda tangan (JWKS), iss, aud, dan exp. */
export async function verifikasiJwt(jwt: string, opsi: { nonce?: string; tanpaExp?: boolean } = {}) {
  const [h, p, s] = jwt.split(".");
  if (!h || !p || !s) throw new Error("JWT tidak valid");
  const header = JSON.parse(Buffer.from(h, "base64url").toString());
  if (header.alg !== "RS256") throw new Error("Algoritme JWT tidak didukung");
  let key = (await getJwks()).find((k) => k.kid === header.kid);
  if (!key) key = (await getJwks(true)).find((k) => k.kid === header.kid);
  if (!key) throw new Error("Kunci penanda tangan tidak dikenal");
  if (!verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key, format: "jwk" }), Buffer.from(s, "base64url"))) {
    throw new Error("Tanda tangan JWT salah");
  }
  const klaim = JSON.parse(Buffer.from(p, "base64url").toString());
  const now = Math.floor(Date.now() / 1000);
  if (klaim.iss !== SIDIK_URL()) throw new Error("Penerbit JWT tidak cocok");
  if (klaim.aud !== CLIENT_ID()) throw new Error("Audiens JWT tidak cocok");
  if (!opsi.tanpaExp && !(klaim.exp > now - 30)) throw new Error("JWT kedaluwarsa");
  if (opsi.nonce !== undefined && klaim.nonce !== opsi.nonce) throw new Error("Nonce tidak cocok");
  return klaim as Record<string, unknown>;
}

/** Menukar authorization code menjadi token (dengan code_verifier PKCE). */
export async function tukarKode(code: string, verifier: string) {
  const res = await fetch(`${SIDIK_URL()}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth() },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI(), code_verifier: verifier }),
    signal: AbortSignal.timeout(10000),
  });
  const d = await res.json();
  if (!res.ok) throw new Error(d.error_description ?? d.error ?? "Gagal menukar kode");
  return d as { access_token: string; id_token: string; expires_in: number };
}

/** Status token/akun di SIDIK (FR-SSO-05): false bila akun dinonaktifkan atau token dicabut (logout). */
export async function introspeksi(token: string) {
  const res = await fetch(`${SIDIK_URL()}/oauth/introspect`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth() },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Introspeksi HTTP ${res.status}`);
  return Boolean((await res.json()).active);
}

let tokenService: { token: string; habis: number } | null = null;

/** Token client_credentials untuk Integration API, di-cache sampai mendekati kedaluwarsa. */
async function getTokenService() {
  if (tokenService && tokenService.habis > Date.now() + 60_000) return tokenService.token;
  const res = await fetch(`${SIDIK_URL()}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: basicAuth() },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(10000),
  });
  const d = await res.json();
  if (!res.ok) throw new Error(`Token service SIDIK: ${d.error_description ?? d.error ?? res.status}`);
  tokenService = { token: d.access_token, habis: Date.now() + d.expires_in * 1000 };
  return tokenService.token;
}

/** Memanggil Integration API SIDIK; token diperbarui sekali bila ditolak. */
export async function apiSidik<T>(path: string, init: RequestInit = {}, ulang = true): Promise<{ status: number; data: T; headers: Headers }> {
  const res = await fetch(`${SIDIK_URL()}/api/integrasi/v1${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await getTokenService()}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 401 && ulang) {
    tokenService = null;
    return apiSidik(path, init, false);
  }
  return { status: res.status, data: (await res.json()) as T, headers: res.headers };
}

/** Tanda tangan webhook dari SIDIK: HMAC-SHA256(body) dengan kunci SHA-256 hex dari client secret. */
export function cekTandaTanganWebhook(body: string, header: string | null) {
  if (!CLIENT_SECRET() || !header?.startsWith("sha256=")) return false;
  const benar = createHmac("sha256", sha256(CLIENT_SECRET())).update(body).digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(benar);
  return a.length === b.length && timingSafeEqual(a, b);
}

import type { RowDataPacket } from "mysql2/promise";
import { withTransaction } from "@/lib/db";
import {
  ISSUER,
  MASA,
  bacaKredensialClient,
  cekPkce,
  cekToken,
  cocokSecret,
  getClient,
  getIdentitas,
  sha256,
  tandaTanganJwt,
  terbitkanToken,
} from "@/lib/oidc";
import { db } from "@/lib/db";

const galat = (error: string, deskripsi: string, status = 400) =>
  Response.json({ error, error_description: deskripsi }, { status, headers: { "Cache-Control": "no-store" } });

/** Token endpoint: authorization_code (+PKCE), refresh_token, client_credentials (service-to-service, FR-API-05). */
export async function POST(req: Request) {
  const form = new URLSearchParams(await req.text());
  const { clientId, secret } = bacaKredensialClient(req, form);
  const client = await getClient(clientId);
  if (!client) return galat("invalid_client", "Client tidak dikenal.", 401);
  // Client confidential wajib menyertakan secret; client publik (tanpa secret) bergantung pada PKCE.
  if (client.secret_hash && !cocokSecret(client, secret)) return galat("invalid_client", "Client secret salah.", 401);
  const grant = form.get("grant_type");
  const now = Math.floor(Date.now() / 1000);

  if (grant === "client_credentials") {
    if (!client.secret_hash || !client.service_scope) return galat("unauthorized_client", "Client tidak diizinkan memakai client_credentials.");
    const izin = client.service_scope.split(" ");
    const diminta = (form.get("scope") ?? client.service_scope).split(" ").filter(Boolean);
    if (diminta.some((s) => !izin.includes(s))) return galat("invalid_scope", `Scope yang diizinkan: ${client.service_scope}`);
    const token = await terbitkanToken({ jenis: "access", clientId, userId: null, sessionId: null, scope: diminta.join(" "), detik: MASA.service });
    return Response.json({ access_token: token, token_type: "Bearer", expires_in: MASA.service, scope: diminta.join(" ") }, { headers: { "Cache-Control": "no-store" } });
  }

  let userId: number;
  let sessionId: number | null;
  let scope: string;
  let nonce: string | null = null;

  if (grant === "authorization_code") {
    const code = form.get("code") ?? "";
    const hasil = await withTransaction(async (conn) => {
      const [[c]] = await conn.query<RowDataPacket[]>(
        "SELECT * FROM oauth_code WHERE code_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE",
        [sha256(code)],
      );
      if (!c) return null;
      await conn.execute("UPDATE oauth_code SET used_at = NOW() WHERE code_hash = ?", [c.code_hash]);
      return c;
    });
    if (!hasil || hasil.client_id !== clientId) return galat("invalid_grant", "Kode tidak valid, sudah dipakai, atau kedaluwarsa.");
    if (hasil.redirect_uri !== form.get("redirect_uri")) return galat("invalid_grant", "redirect_uri tidak cocok.");
    if (!cekPkce(form.get("code_verifier") ?? "", hasil.code_challenge)) return galat("invalid_grant", "code_verifier PKCE salah.");
    userId = hasil.user_id;
    sessionId = hasil.session_id;
    scope = hasil.scope;
    nonce = hasil.nonce;
  } else if (grant === "refresh_token") {
    const lama = await cekToken(form.get("refresh_token") ?? "", "refresh");
    if (!lama || lama.client_id !== clientId || !lama.user_id) return galat("invalid_grant", "Refresh token tidak valid.");
    // Rotasi refresh token.
    await db.execute("UPDATE oauth_token SET dicabut_at = NOW() WHERE token_hash = ?", [sha256(form.get("refresh_token")!)]);
    userId = lama.user_id;
    sessionId = lama.session_id;
    scope = lama.scope;
  } else {
    return galat("unsupported_grant_type", "grant_type tidak didukung.");
  }

  const id = await getIdentitas(userId);
  if (!id) return galat("invalid_grant", "Akun tidak aktif.");
  const accessToken = await terbitkanToken({ jenis: "access", clientId, userId, sessionId, scope, detik: MASA.access });
  const refreshToken = scope.split(" ").includes("offline_access")
    ? await terbitkanToken({ jenis: "refresh", clientId, userId, sessionId, scope, detik: MASA.refresh })
    : undefined;
  const idToken = await tandaTanganJwt({
    iss: ISSUER(),
    aud: clientId,
    iat: now,
    exp: now + MASA.id,
    auth_time: now,
    ...(nonce ? { nonce } : {}),
    ...(sessionId ? { sid: String(sessionId) } : {}),
    ...id,
  });
  return Response.json(
    { access_token: accessToken, token_type: "Bearer", expires_in: MASA.access, id_token: idToken, scope, ...(refreshToken ? { refresh_token: refreshToken } : {}) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

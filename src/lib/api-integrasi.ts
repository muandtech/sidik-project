import "server-only";
import { bearer, cekToken } from "@/lib/oidc";

export type Scope = "kelas:read" | "peserta:read" | "nilai:write" | "presensi:write";

export const jsonGalat = (status: number, error: string, pesan: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error, message: pesan, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

/** FR-API-05: token service (client_credentials) wajib dan harus memiliki scope yang diminta. */
export async function requireService(req: Request, scope: Scope) {
  const token = bearer(req);
  const t = token ? await cekToken(token) : null;
  if (!t || t.user_id !== null) {
    return { galat: jsonGalat(401, "invalid_token", "Gunakan access token client_credentials yang masih berlaku.") };
  }
  if (!t.scope.split(" ").includes(scope)) {
    return { galat: jsonGalat(403, "insufficient_scope", `Token tidak memiliki scope ${scope}.`) };
  }
  return { clientId: t.client_id };
}

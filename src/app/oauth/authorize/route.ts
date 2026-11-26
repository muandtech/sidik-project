import { NextResponse, type NextRequest } from "next/server";
import { catatAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { MASA, acak, daftarUri, getClient, sha256 } from "@/lib/oidc";
import { getSessionUser } from "@/lib/session";

function galat(pesan: string) {
  return new Response(`Permintaan login SSO tidak valid: ${pesan}`, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/**
 * Authorization endpoint (Authorization Code + PKCE S256). Pengguna yang belum login diarahkan ke /login
 * lalu kembali ke sini; aplikasi first-party tidak memerlukan layar persetujuan.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const client = await getClient(p.get("client_id") ?? "");
  if (!client) return galat("client_id tidak terdaftar.");
  const redirectUri = p.get("redirect_uri") ?? "";
  if (!daftarUri(client.redirect_uris).includes(redirectUri)) return galat("redirect_uri tidak terdaftar untuk client ini.");

  const kembali = (param: Record<string, string>) => {
    const url = new URL(redirectUri);
    for (const [k, v] of Object.entries(param)) url.searchParams.set(k, v);
    if (p.get("state")) url.searchParams.set("state", p.get("state")!);
    return NextResponse.redirect(url);
  };
  if (p.get("response_type") !== "code") return kembali({ error: "unsupported_response_type" });
  const scope = (p.get("scope") ?? "").split(" ").filter(Boolean);
  if (!scope.includes("openid")) return kembali({ error: "invalid_scope", error_description: "scope openid wajib" });
  const diizinkan = new Set([...client.scope.split(" "), "openid", "offline_access"]);
  const scopeFinal = scope.filter((s) => diizinkan.has(s)).join(" ");
  const challenge = p.get("code_challenge") ?? "";
  if (p.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    return kembali({ error: "invalid_request", error_description: "PKCE S256 wajib" });
  }

  const user = await getSessionUser();
  if (!user || p.get("prompt") === "login") {
    if (p.get("prompt") === "none") return kembali({ error: "login_required" });
    const login = new URL("/login", req.nextUrl.origin);
    const lanjut = new URL(req.nextUrl.href);
    lanjut.searchParams.delete("prompt");
    login.searchParams.set("next", `${lanjut.pathname}${lanjut.search}`);
    return NextResponse.redirect(login);
  }

  const code = acak(32);
  await db.execute(
    `INSERT INTO oauth_code (code_hash, client_id, user_id, session_id, redirect_uri, scope, code_challenge, nonce, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? SECOND)`,
    [sha256(code), client.client_id, user.userId, user.sessionId, redirectUri, scopeFinal, challenge, p.get("nonce")?.slice(0, 255) ?? null, MASA.code],
  );
  await catatAudit(user.userId, "sso_login", `client ${client.client_id}`);
  return kembali({ code });
}

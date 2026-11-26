import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { acak, urlAuthorize } from "@/lib/sidik";

/** FR-EL-15: login hanya lewat SSO SIDIK (Authorization Code + PKCE); tidak ada registrasi mandiri. */
export async function GET(req: NextRequest) {
  const state = acak(24);
  const verifier = acak(48);
  const nonce = acak(16);
  const next = req.nextUrl.searchParams.get("next");
  await db.execute("DELETE FROM oidc_state WHERE expires_at < NOW()");
  await db.execute("INSERT INTO oidc_state (state, code_verifier, nonce, next, expires_at) VALUES (?, ?, ?, ?, NOW() + INTERVAL 10 MINUTE)", [
    state,
    verifier,
    nonce,
    next && next.startsWith("/") && !next.startsWith("//") ? next : null,
  ]);
  return NextResponse.redirect(urlAuthorize(state, verifier, nonce));
}

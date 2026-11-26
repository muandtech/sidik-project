import { NextResponse, type NextRequest } from "next/server";
import { catatAudit } from "@/lib/audit";
import { daftarUri, getClient, logoutSso } from "@/lib/oidc";
import { deleteSession, getSessionUser } from "@/lib/session";

/**
 * End-session endpoint (FR-SSO-04): logout dari E-Learning juga mengakhiri session SIDIK dan client lain,
 * lalu kembali ke post_logout_redirect_uri yang terdaftar.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const user = await getSessionUser();
  if (user) {
    await logoutSso(user.userId, user.sessionId);
    await deleteSession();
    await catatAudit(user.userId, "logout", "single logout via SSO");
  }
  const client = p.get("client_id") ? await getClient(p.get("client_id")!) : null;
  const tujuan = p.get("post_logout_redirect_uri");
  if (client && tujuan && daftarUri(client.post_logout_uris).includes(tujuan)) {
    const url = new URL(tujuan);
    if (p.get("state")) url.searchParams.set("state", p.get("state")!);
    return NextResponse.redirect(url);
  }
  return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
}

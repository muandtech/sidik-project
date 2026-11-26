import { db } from "@/lib/db";
import { verifikasiJwt } from "@/lib/sidik";

/** FR-SSO-04: SIDIK memberi tahu logout; seluruh session E-Learning terkait (sid/sub) diakhiri. */
export async function POST(req: Request) {
  const form = new URLSearchParams(await req.text());
  try {
    const k = await verifikasiJwt(form.get("logout_token") ?? "", { tanpaExp: true });
    const events = k.events as Record<string, unknown> | undefined;
    if (!events?.["http://schemas.openid.net/event/backchannel-logout"]) throw new Error("bukan logout token");
    if (k.sid) await db.execute("DELETE FROM sessions WHERE sidik_sid = ?", [String(k.sid)]);
    else await db.execute("DELETE s FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.sidik_user_id = ?", [Number(k.sub)]);
    return new Response(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 400 });
  }
}

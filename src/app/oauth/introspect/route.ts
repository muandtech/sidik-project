import { bacaKredensialClient, cekToken, cocokSecret, getClient, getIdentitas } from "@/lib/oidc";

/** RFC 7662: E-Learning dapat memeriksa apakah token/akun masih aktif (FR-SSO-05: akun nonaktif → active=false). */
export async function POST(req: Request) {
  const form = new URLSearchParams(await req.text());
  const { clientId, secret } = bacaKredensialClient(req, form);
  const client = await getClient(clientId);
  if (!client || !cocokSecret(client, secret)) return Response.json({ error: "invalid_client" }, { status: 401 });
  const jenis = form.get("token_type_hint") === "refresh_token" ? "refresh" : "access";
  const t = await cekToken(form.get("token") ?? "", jenis);
  if (!t) return Response.json({ active: false });
  const id = t.user_id ? await getIdentitas(t.user_id) : null;
  if (t.user_id && !id) return Response.json({ active: false });
  return Response.json({
    active: true,
    client_id: t.client_id,
    scope: t.scope,
    exp: t.exp,
    token_type: "Bearer",
    ...(id ? { sub: id.sub, username: id.preferred_username, role: id.role } : {}),
  });
}

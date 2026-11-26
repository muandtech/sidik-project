import { bearer, cekToken, getIdentitas } from "@/lib/oidc";

async function handle(req: Request) {
  const token = bearer(req);
  const t = token ? await cekToken(token) : null;
  if (!t?.user_id) {
    return Response.json({ error: "invalid_token" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' } });
  }
  const id = await getIdentitas(t.user_id);
  if (!id) return Response.json({ error: "invalid_token" }, { status: 401 });
  return Response.json(id, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;

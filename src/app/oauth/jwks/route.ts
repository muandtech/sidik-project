import { getJwks } from "@/lib/oidc";

export async function GET() {
  return Response.json(await getJwks(), { headers: { "Cache-Control": "public, max-age=300" } });
}

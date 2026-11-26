import { ISSUER } from "@/lib/oidc";

// Discovery OIDC (SD-S2-02).
export function GET() {
  const iss = ISSUER();
  return Response.json({
    issuer: iss,
    authorization_endpoint: `${iss}/oauth/authorize`,
    token_endpoint: `${iss}/oauth/token`,
    userinfo_endpoint: `${iss}/oauth/userinfo`,
    jwks_uri: `${iss}/oauth/jwks`,
    introspection_endpoint: `${iss}/oauth/introspect`,
    end_session_endpoint: `${iss}/oauth/logout`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token", "client_credentials"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
    scopes_supported: ["openid", "profile", "email", "role", "offline_access"],
    claims_supported: ["sub", "name", "email", "preferred_username", "nomor_induk", "nim", "nidn", "role", "roles", "prodi", "sid"],
    backchannel_logout_supported: true,
    backchannel_logout_session_supported: true,
  });
}

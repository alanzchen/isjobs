import { apiJson } from "@/lib/api-request";
import { getAppUrl } from "@/lib/app-url";
import { apiScopes } from "@/lib/domain";
import { oauthCorsPreflight, withOAuthCors } from "@/lib/oauth-http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const issuer = getAppUrl();
  return withOAuthCors(request, apiJson({
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: apiScopes,
    authorization_response_iss_parameter_supported: false,
    protected_resources: [`${issuer}/mcp`, `${issuer}/api/v1`],
  }));
}

export async function OPTIONS(request: Request) {
  return oauthCorsPreflight(request, "GET, OPTIONS");
}

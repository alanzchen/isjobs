import { registerOAuthClient, OAuthError, readOAuthJsonRequest } from "@/lib/oauth";
import { consumeAuthRateLimit } from "@/lib/db/queries";
import { clientAddress } from "@/lib/passkey-http";
import { hashToken } from "@/lib/token-crypto";
import {
  oauthCorsPreflight,
  validateOAuthOrigin,
  withOAuthCors,
} from "@/lib/oauth-http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const originFailure = validateOAuthOrigin(request);
  if (originFailure) {
    return originFailure;
  }
  try {
    const allowed = await consumeAuthRateLimit({
      key: `oauth:register:address:${hashToken(clientAddress(request))}`,
      limit: 20,
      windowSeconds: 60 * 60,
    });
    if (!allowed) {
      throw new OAuthError("temporarily_unavailable", "Too many client registration attempts.", 429);
    }
    const client = await registerOAuthClient(await readOAuthJsonRequest(request));
    return withOAuthCors(request, Response.json(
      {
        client_id: client.clientId,
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: client.grantTypes,
        response_types: ["code"],
        token_endpoint_auth_method: client.tokenEndpointAuthMethod,
        client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
      },
      { status: 201, headers: { "cache-control": "no-store" } },
    ));
  } catch (error) {
    if (error instanceof OAuthError) {
      return withOAuthCors(request, Response.json(
        { error: error.code, error_description: error.message },
        { status: error.status, headers: { "cache-control": "no-store" } },
      ));
    }
    const requestId = crypto.randomUUID();
    console.error("Unexpected OAuth client registration failure", { requestId, error });
    return withOAuthCors(request, Response.json(
      { error: "server_error", error_description: "Unable to register the client.", request_id: requestId },
      { status: 500, headers: { "cache-control": "no-store" } },
    ));
  }
}

export async function OPTIONS(request: Request) {
  return oauthCorsPreflight(request, "POST, OPTIONS");
}

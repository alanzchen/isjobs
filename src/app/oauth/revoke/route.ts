import { consumeAuthRateLimit } from "@/lib/db/queries";
import { OAuthError, readOAuthFormRequest, revokeOAuthToken } from "@/lib/oauth";
import {
  oauthCorsPreflight,
  validateOAuthOrigin,
  withOAuthCors,
} from "@/lib/oauth-http";
import { clientAddress } from "@/lib/passkey-http";
import { hashToken } from "@/lib/token-crypto";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const originFailure = validateOAuthOrigin(request);
  if (originFailure) {
    return originFailure;
  }
  try {
    const allowed = await consumeAuthRateLimit({
      key: `oauth:revoke:address:${hashToken(clientAddress(request))}`,
      limit: 120,
      windowSeconds: 60 * 60,
    });
    if (!allowed) {
      throw new OAuthError("temporarily_unavailable", "Too many revocation requests.", 429);
    }
    const form = await readOAuthFormRequest(request);
    const token = form.get("token")?.trim();
    const clientId = form.get("client_id")?.trim();
    if (!token || !clientId) {
      throw new OAuthError("invalid_request", "token and client_id are required.");
    }
    await revokeOAuthToken(token, clientId);
    return withOAuthCors(
      request,
      new Response(null, { status: 200, headers: { "cache-control": "no-store" } }),
    );
  } catch (error) {
    if (error instanceof OAuthError) {
      return withOAuthCors(request, Response.json(
        { error: error.code, error_description: error.message },
        { status: error.status, headers: { "cache-control": "no-store" } },
      ));
    }
    const requestId = crypto.randomUUID();
    console.error("Unexpected OAuth revocation failure", { requestId, error });
    return withOAuthCors(request, Response.json(
      { error: "server_error", error_description: "Unable to revoke the token.", request_id: requestId },
      { status: 500, headers: { "cache-control": "no-store" } },
    ));
  }
}

export async function OPTIONS(request: Request) {
  return oauthCorsPreflight(request, "POST, OPTIONS");
}

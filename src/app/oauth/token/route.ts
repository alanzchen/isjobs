import { consumeAuthRateLimit } from "@/lib/db/queries";
import { exchangeOAuthToken, OAuthError, readOAuthFormRequest } from "@/lib/oauth";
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
      key: `oauth:token:address:${hashToken(clientAddress(request))}`,
      limit: 300,
      windowSeconds: 15 * 60,
    });
    if (!allowed) {
      throw new OAuthError("temporarily_unavailable", "Too many token requests.", 429);
    }
    const result = await exchangeOAuthToken(await readOAuthFormRequest(request));
    return withOAuthCors(request, oauthJson(result));
  } catch (error) {
    return withOAuthCors(request, oauthErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return oauthCorsPreflight(request, "POST, OPTIONS");
}

function oauthJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", pragma: "no-cache" },
  });
}

function oauthErrorResponse(error: unknown) {
  if (error instanceof OAuthError) {
    return oauthJson({ error: error.code, error_description: error.message }, error.status);
  }
  const requestId = crypto.randomUUID();
  console.error("Unexpected OAuth token failure", { requestId, error });
  return oauthJson(
    { error: "server_error", error_description: "The authorization server could not process the request.", request_id: requestId },
    500,
  );
}

import { ApiError } from "@/lib/api-errors";
import { getAppUrl } from "@/lib/app-url";
import { findApiTokenByHash } from "@/lib/db/queries";
import type { ApiTokenKind, PublicUser } from "@/lib/db/types";
import type { ApiScope } from "@/lib/domain";
import { hashToken } from "@/lib/token-crypto";

export type ApiPrincipal = {
  user: PublicUser;
  scopes: ApiScope[];
  tokenId: string;
  tokenKind: ApiTokenKind;
  oauthClientId: string | null;
};

export async function authenticateApiRequest(request: Request): Promise<ApiPrincipal> {
  const authorization = request.headers.get("authorization");
  const match = authorization?.match(/^Bearer[ \t]+([A-Za-z0-9._~-]{24,512})$/i);
  if (!match) {
    throw new ApiError(401, "invalid_token", "A valid bearer token is required.");
  }

  const record = await findApiTokenByHash(hashToken(match[1]));
  if (!record) {
    throw new ApiError(401, "invalid_token", "The bearer token is invalid, expired, or revoked.");
  }

  if (record.tokenKind === "oauth_access") {
    const resource =
      new URL(request.url).pathname === "/mcp" ? `${getAppUrl()}/mcp` : `${getAppUrl()}/api/v1`;
    if (record.resource !== resource) {
      throw new ApiError(401, "invalid_token", "The bearer token is not valid for this resource.");
    }
  }

  return {
    user: record.user,
    scopes: record.scopes,
    tokenId: record.id,
    tokenKind: record.tokenKind,
    oauthClientId: record.oauthClientId,
  };
}

export function assertApiScope(principal: ApiPrincipal, scope: ApiScope): void {
  if (!principal.scopes.includes(scope)) {
    throw new ApiError(403, "insufficient_scope", `The ${scope} scope is required.`, undefined, scope);
  }
}

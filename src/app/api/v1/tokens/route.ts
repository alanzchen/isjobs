import { ApiError, apiErrorResponse, validationApiError } from "@/lib/api-errors";
import { apiJson, readJsonBody, requireSameOrigin } from "@/lib/api-request";
import { getCurrentUser } from "@/lib/auth";
import { insertApiToken, listApiTokensForUser } from "@/lib/db/queries";
import { apiTokenCreateSchema } from "@/lib/domain";
import { hashToken, makeOpaqueToken, tokenDisplayPrefix } from "@/lib/token-crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      throw new ApiError(401, "authentication_required", "Sign in to manage API tokens.");
    }
    const tokens = await listApiTokensForUser(user.id);
    return apiJson({ tokens, count: tokens.length });
  } catch (error) {
    return apiErrorResponse(error, { authentication: "session" });
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) {
      throw new ApiError(401, "authentication_required", "Sign in to manage API tokens.");
    }
    const parsed = apiTokenCreateSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw validationApiError(parsed.error);
    }

    const token = makeOpaqueToken("isj_pat_");
    const credential = await insertApiToken({
      userId: user.id,
      name: parsed.data.name,
      tokenHash: hashToken(token),
      tokenPrefix: tokenDisplayPrefix(token),
      scopes: [...new Set(parsed.data.scopes)],
      expiresAt: new Date(Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000),
    });
    return apiJson({ token, credential }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, { authentication: "session" });
  }
}

import { ApiError, apiErrorResponse, notFoundError } from "@/lib/api-errors";
import { parseUuid, requireSameOrigin } from "@/lib/api-request";
import { getCurrentUser } from "@/lib/auth";
import { revokeApiToken } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await getCurrentUser();
    if (!user) {
      throw new ApiError(401, "authentication_required", "Sign in to manage API tokens.");
    }
    const tokenId = parseUuid((await context.params).id, "API token");
    if (!(await revokeApiToken(tokenId, user.id))) {
      throw notFoundError("API token");
    }
    return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error, { authentication: "session" });
  }
}

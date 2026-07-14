import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, parseUuid, readJsonBody } from "@/lib/api-request";
import {
  deleteTrackerApplication,
  getTrackerApplication,
  updateTrackerApplication,
} from "@/lib/services/tracker";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:read");
    const application = await getTrackerApplication(
      principal.user.id,
      parseUuid((await context.params).id, "Application"),
    );
    return withApiCors(request, apiJson({ application }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:write");
    const application = await updateTrackerApplication(
      principal.user,
      parseUuid((await context.params).id, "Application"),
      await readJsonBody(request),
    );
    return withApiCors(request, apiJson({ application }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:write");
    await deleteTrackerApplication(
      principal.user,
      parseUuid((await context.params).id, "Application"),
    );
    return withApiCors(
      request,
      new Response(null, { status: 204, headers: { "cache-control": "no-store" } }),
    );
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "GET, PATCH, DELETE, OPTIONS");
}

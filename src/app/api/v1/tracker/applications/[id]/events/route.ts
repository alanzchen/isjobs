import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import {
  apiJson,
  parseApiListPagination,
  parseUuid,
  readJsonBody,
} from "@/lib/api-request";
import { createTrackerEvent, listTrackerEvents } from "@/lib/services/tracker";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:read");
    const pagination = parseApiListPagination(new URL(request.url).searchParams);
    const applicationId = parseUuid((await context.params).id, "Application");
    const events = pagination
      ? await listTrackerEvents(principal.user.id, applicationId, pagination)
      : await listTrackerEvents(principal.user.id, applicationId);
    return withApiCors(
      request,
      apiJson({ events, count: events.length, ...(pagination ?? {}) }),
    );
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function POST(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:write");
    const event = await createTrackerEvent(
      principal.user,
      parseUuid((await context.params).id, "Application"),
      await readJsonBody(request),
    );
    return withApiCors(request, apiJson({ event }, { status: 201 }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "GET, POST, OPTIONS");
}

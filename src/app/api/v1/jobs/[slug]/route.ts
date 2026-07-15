import { apiErrorResponse } from "@/lib/api-errors";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { publicApiJson } from "@/lib/api-request";
import { getApiJobBySlug } from "@/lib/services/jobs";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const job = await getApiJobBySlug((await context.params).slug);
    return withApiCors(request, publicApiJson({ job }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "GET, OPTIONS");
}

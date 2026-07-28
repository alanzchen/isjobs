import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, readJsonBody } from "@/lib/api-request";
import { submitJobEditSuggestion } from "@/lib/services/job-suggestions";

type RouteContext = { params: Promise<{ slug: string }> };

export async function POST(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;

  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "jobs:suggest");
    const suggestion = await submitJobEditSuggestion(
      principal,
      (await context.params).slug,
      await readJsonBody(request),
    );
    return withApiCors(request, apiJson({ suggestion }, { status: 201 }));
  } catch (error) {
    return withApiCors(
      request,
      apiErrorResponse(error, {
        unexpectedErrorLogging: "metadata_only",
      }),
    );
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "POST, OPTIONS");
}

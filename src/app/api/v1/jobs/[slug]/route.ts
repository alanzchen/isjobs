import { revalidateTag } from "next/cache";

import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, publicApiJson, readJsonBody } from "@/lib/api-request";
import { publicJobsCacheTag } from "@/lib/public-cache-tags";
import {
  getApiJobBySlug,
  unpublishJobForActor,
  updateJobForActor,
} from "@/lib/services/jobs";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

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

export async function PATCH(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "jobs:edit");
    const job = await updateJobForActor(
      principal.user,
      (await context.params).slug,
      await readJsonBody(request),
    );
    revalidateTag(publicJobsCacheTag, { expire: 0 });
    await invalidateVercelCdnTag(publicJobsCacheTag);
    return withApiCors(request, apiJson({ job }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "jobs:edit");
    await unpublishJobForActor(principal.user, (await context.params).slug);
    revalidateTag(publicJobsCacheTag, { expire: 0 });
    await invalidateVercelCdnTag(publicJobsCacheTag);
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

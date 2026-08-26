import { revalidateTag } from "next/cache";

import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, publicApiJson, readJsonBody } from "@/lib/api-request";
import { publicJobCacheTag, publicJobCacheTags } from "@/lib/public-cache-tags";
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
    const { slug } = await context.params;
    const job = await getApiJobBySlug(slug);
    return withApiCors(request, publicApiJson({ job }, {}, [publicJobCacheTag(slug)]));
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
    const { slug } = await context.params;
    const job = await updateJobForActor(
      principal.user,
      slug,
      await readJsonBody(request),
    );
    await invalidatePublicJobCacheTags([slug, job.slug]);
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
    const { slug } = await context.params;
    await unpublishJobForActor(principal.user, slug);
    await invalidatePublicJobCacheTags([slug]);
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

async function invalidatePublicJobCacheTags(slugs: readonly string[]): Promise<void> {
  const cacheTags = publicJobCacheTags(slugs);
  for (const cacheTag of cacheTags) {
    revalidateTag(cacheTag, { expire: 0 });
  }
  await Promise.all(cacheTags.map((cacheTag) => invalidateVercelCdnTag(cacheTag)));
}

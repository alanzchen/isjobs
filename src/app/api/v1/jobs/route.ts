import { revalidateTag } from "next/cache";

import { apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, publicApiJson, readJsonBody } from "@/lib/api-request";
import { publicJobsCacheTag } from "@/lib/public-cache-tags";
import { listApiJobs, submitJobForActor } from "@/lib/services/jobs";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

export async function GET(request: Request) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const params = new URL(request.url).searchParams;
    const types = [...params.getAll("type"), ...splitParameter(params.get("types"))];
    const tracks = [...params.getAll("track"), ...splitParameter(params.get("tracks"))];
    const regions = [...params.getAll("region"), ...splitParameter(params.get("regions"))];
    const limit = params.get("limit");
    const offset = params.get("offset");
    const jobs = await listApiJobs({
      ...(params.get("q") ? { q: params.get("q") } : {}),
      ...(params.get("season") || params.get("seasonSlug")
        ? { seasonSlug: params.get("season") ?? params.get("seasonSlug") }
        : {}),
      ...(types.length ? { types } : {}),
      ...(tracks.length ? { tracks } : {}),
      ...(regions.length ? { regions } : {}),
      limit: limit ? Number(limit) : 50,
      offset: offset ? Number(offset) : 0,
    });
    return withApiCors(request, publicApiJson({ jobs, count: jobs.length }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function POST(request: Request) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "jobs:write");
    const job = await submitJobForActor(principal.user, await readJsonBody(request));
    revalidateTag(publicJobsCacheTag, { expire: 0 });
    await invalidateVercelCdnTag(publicJobsCacheTag);
    return withApiCors(request, apiJson({ job }, { status: 201 }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "GET, POST, OPTIONS");
}

function splitParameter(value: string | null): string[] {
  return value ? value.split(",").map((item) => item.trim()).filter(Boolean) : [];
}

import { ApiError, apiErrorResponse } from "@/lib/api-errors";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { apiJson, parseApiListPagination, readJsonBody } from "@/lib/api-request";
import { applicationStatuses, type ApplicationStatus } from "@/lib/domain";
import { isSeasonSlug } from "@/lib/seasons";
import {
  createTrackerApplication,
  listTrackerApplications,
} from "@/lib/services/tracker";

export async function GET(request: Request) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:read");
    const searchParams = new URL(request.url).searchParams;
    const requestedStatuses = searchParams
      .getAll("status")
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean);
    if (requestedStatuses.some((status) => !applicationStatuses.includes(status as ApplicationStatus))) {
      throw new ApiError(422, "validation_error", "One or more application statuses are invalid.");
    }
    const seasonSlug = readTrackerSeasonSlug(searchParams);
    const pagination = parseApiListPagination(searchParams);
    const options = {
      ...(requestedStatuses.length
        ? { statuses: requestedStatuses as ApplicationStatus[] }
        : {}),
      ...(seasonSlug ? { seasonSlug } : {}),
      ...(pagination ?? {}),
    };
    const applications = Object.keys(options).length
      ? await listTrackerApplications(principal.user.id, options)
      : await listTrackerApplications(principal.user.id);
    return withApiCors(
      request,
      apiJson({
        applications,
        count: applications.length,
        ...(pagination ?? {}),
      }),
    );
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function POST(request: Request) {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;
  try {
    const principal = await authenticateApiRequest(request);
    assertApiScope(principal, "tracker:write");
    const application = await createTrackerApplication(principal.user, await readJsonBody(request));
    return withApiCors(request, apiJson({ application }, { status: 201 }));
  } catch (error) {
    return withApiCors(request, apiErrorResponse(error));
  }
}

export async function OPTIONS(request: Request) {
  return apiCorsPreflight(request, "GET, POST, OPTIONS");
}

function readTrackerSeasonSlug(searchParams: URLSearchParams): string | undefined {
  const season = searchParams.get("season");
  const compatibilitySeason = searchParams.get("seasonSlug");
  if (season !== null && compatibilitySeason !== null && season !== compatibilitySeason) {
    throw new ApiError(
      422,
      "validation_error",
      "The season and seasonSlug parameters must match when both are provided.",
    );
  }

  const requestedSeason = season ?? compatibilitySeason;
  if (requestedSeason === null) {
    return undefined;
  }
  if (!isSeasonSlug(requestedSeason)) {
    throw new ApiError(
      422,
      "validation_error",
      "Season must be a canonical four-digit starting year.",
    );
  }
  return requestedSeason;
}

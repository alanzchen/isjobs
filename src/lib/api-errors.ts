import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { getAppUrl } from "@/lib/app-url";
import type { ApiScope } from "@/lib/domain";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly requiredScope?: ApiScope,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function validationApiError(error: ZodError): ApiError {
  return new ApiError(
    422,
    "validation_error",
    "The request did not pass validation.",
    error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  );
}

export function apiErrorResponse(
  error: unknown,
  options: {
    resource?: "api" | "mcp";
    authentication?: "bearer" | "session";
    unexpectedErrorLogging?: "full" | "metadata_only";
  } = {},
): NextResponse {
  const apiError = error instanceof ApiError ? error : undefined;
  const requestId = apiError ? undefined : randomUUID();
  if (!apiError) {
    console.error(
      "Unexpected API failure",
      options.unexpectedErrorLogging === "metadata_only"
        ? {
            requestId,
            errorName: error instanceof Error ? error.name : typeof error,
          }
        : { requestId, error },
    );
  }

  const status = apiError?.status ?? 500;
  const code = apiError?.code ?? "internal_error";
  const message = apiError?.message ?? "An unexpected error occurred.";
  const resolution = resolutionHint(status, code, Boolean(requestId));
  const headers = new Headers({
    "cache-control": "no-store",
    "content-type": "application/json",
  });
  if (status === 429) {
    headers.set("retry-after", "3600");
  }
  if (
    options.authentication !== "session" &&
    (status === 401 || (status === 403 && apiError?.code === "insufficient_scope"))
  ) {
    const kind = options.resource ?? "api";
    const metadataPath =
      kind === "mcp"
        ? "/.well-known/oauth-protected-resource/mcp"
        : "/.well-known/oauth-protected-resource/api/v1";
    const parameters = [
      `resource_metadata="${getAppUrl()}${metadataPath}"`,
      ...(apiError?.requiredScope ? [`scope="${apiError.requiredScope}"`] : []),
      ...(status === 401 ? [`error="invalid_token"`] : [`error="insufficient_scope"`]),
    ];
    headers.set("www-authenticate", `Bearer ${parameters.join(", ")}`);
  }

  return NextResponse.json(
    {
      error: {
        code,
        message,
        resolution,
        ...(apiError?.details === undefined ? {} : { details: apiError.details }),
      },
      ...(requestId ? { requestId } : {}),
    },
    { status, headers },
  );
}

export function notFoundError(entity = "Resource"): ApiError {
  return new ApiError(404, "not_found", `${entity} not found.`);
}

function resolutionHint(status: number, code: string, hasRequestId: boolean): string {
  if (code === "invalid_origin") {
    return "Send the request without a browser Origin header or use an origin allowed by the service.";
  }
  if (status === 400) {
    return "Correct the request syntax and retry using the schema in the OpenAPI document.";
  }
  if (status === 401) {
    return "Provide a valid bearer token or complete the documented sign-in or OAuth flow.";
  }
  if (status === 403) {
    return "Request the required scope or use an account with permission for this resource.";
  }
  if (status === 404) {
    return "Check the request URL and use the API index or OpenAPI document to find a supported endpoint.";
  }
  if (status === 413) {
    return "Reduce the request body size and retry.";
  }
  if (status === 415) {
    return "Send the media type required by the operation, usually application/json.";
  }
  if (status === 422) {
    return "Correct the invalid fields described in error.details and retry.";
  }
  if (status === 429) {
    return "Wait for the Retry-After interval before retrying.";
  }
  if (hasRequestId) {
    return "Retry later; if the problem continues, report the requestId through the IS Jobs contact route.";
  }
  return "Review the request against the OpenAPI document before retrying.";
}

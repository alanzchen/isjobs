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
  const headers = new Headers({
    "cache-control": "no-store",
    "content-type": "application/json",
  });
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

import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api-errors";
import { getAppUrl } from "@/lib/app-url";
import { uuidSchema } from "@/lib/domain";
import { publicJobsCacheTag } from "@/lib/public-cache-tags";

const maximumJsonBytes = 128 * 1024;

export const publicReadCacheControl = "public, s-maxage=300, stale-while-revalidate=3600";
export const defaultPrivateListLimit = 100;
export const maximumPrivateListLimit = 200;
export const maximumPrivateListOffset = 10_000;

export function parseApiListPagination(searchParams: URLSearchParams): {
  limit: number;
  offset: number;
} | undefined {
  const rawLimit = searchParams.get("limit");
  const rawOffset = searchParams.get("offset");
  if (rawLimit === null && rawOffset === null) {
    return undefined;
  }

  return {
    limit: parseBoundedInteger(
      rawLimit,
      "limit",
      1,
      maximumPrivateListLimit,
      defaultPrivateListLimit,
    ),
    offset: parseBoundedInteger(
      rawOffset,
      "offset",
      0,
      maximumPrivateListOffset,
      0,
    ),
  };
}

function parseBoundedInteger(
  rawValue: string | null,
  label: string,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  if (rawValue === null) return fallback;
  if (!/^\d+$/.test(rawValue)) {
    throw new ApiError(
      422,
      "validation_error",
      `${label} must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new ApiError(
      422,
      "validation_error",
      `${label} must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  return value;
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new ApiError(415, "unsupported_media_type", "Content-Type must be application/json.");
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maximumJsonBytes) {
    throw new ApiError(413, "payload_too_large", "The JSON request body is too large.");
  }
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maximumJsonBytes) {
      throw new ApiError(413, "payload_too_large", "The JSON request body is too large.");
    }
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(400, "invalid_json", "The request body must contain valid JSON.");
  }
}

export function parseUuid(value: string, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new ApiError(404, "not_found", `${label} not found.`);
  }
  return parsed.data;
}

export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== getAppUrl()) {
    throw new ApiError(403, "invalid_origin", "A same-origin browser request is required.");
  }
}

export function apiJson(data: unknown, init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  if (!headers.has("cache-control")) {
    headers.set("cache-control", "no-store");
  }
  return NextResponse.json(data, { ...init, headers });
}

export function publicApiJson(
  data: unknown,
  init: ResponseInit = {},
  cacheTags: readonly string[] = [publicJobsCacheTag],
): NextResponse {
  const headers = new Headers(init.headers);
  applyPublicCacheHeaders(headers, cacheTags);
  return apiJson(data, { ...init, headers });
}

export function publicCacheHeaders(cacheTags: readonly string[]): Headers {
  const headers = new Headers();
  applyPublicCacheHeaders(headers, cacheTags);
  return headers;
}

function applyPublicCacheHeaders(headers: Headers, cacheTags: readonly string[]): void {
  headers.set("cache-control", publicReadCacheControl);
  if (cacheTags.length > 0) {
    headers.set("vercel-cache-tag", cacheTags.join(","));
  }
}

import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api-errors";
import { getAppUrl } from "@/lib/app-url";
import { uuidSchema } from "@/lib/domain";

const maximumJsonBytes = 128 * 1024;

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
  headers.set("cache-control", "no-store");
  return NextResponse.json(data, { ...init, headers });
}

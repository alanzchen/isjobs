import { NextResponse } from "next/server";

import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { getOpenApiDocument } from "@/lib/openapi";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const originFailure = validateApiOrigin(request);
  if (originFailure) {
    return originFailure;
  }
  return withApiCors(request, NextResponse.json(getOpenApiDocument(), {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  }));
}

export async function OPTIONS(request: Request): Promise<Response> {
  return apiCorsPreflight(request, "GET, OPTIONS");
}

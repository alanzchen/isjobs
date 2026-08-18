import { NextResponse } from "next/server";

import { apiCorsPreflight, withApiCors } from "@/lib/api-cors";
import { getOpenApiDocument } from "@/lib/openapi";

export async function GET(request: Request): Promise<Response> {
  return withApiCors(request, NextResponse.json(getOpenApiDocument(), {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  }));
}

export async function OPTIONS(request: Request): Promise<Response> {
  return apiCorsPreflight(request, "GET, OPTIONS");
}

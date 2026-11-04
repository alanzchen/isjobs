import { NextResponse } from "next/server";

import { apiCorsPreflight, validateApiOrigin, withApiCors } from "@/lib/api-cors";
import { publicReadCacheControl } from "@/lib/api-request";
import { getAppUrl } from "@/lib/app-url";

export function GET(request: Request): Response {
  const originFailure = validateApiOrigin(request);
  if (originFailure) return originFailure;

  const origin = getAppUrl();
  return withApiCors(
    request,
    NextResponse.json(
      {
        name: "IS Jobs API",
        description:
          "Public academic Information Systems job reads require no token. Free accounts provide self-service scoped credentials for documented write and private tracker operations.",
        apiVersion: "v1",
        documentationUrl: `${origin}/developers`,
        openapiUrl: `${origin}/openapi.json`,
        jobsUrl: `${origin}/api/v1/jobs`,
        mcpUrl: `${origin}/mcp`,
        authenticationUrl: `${origin}/dashboard/settings#api-access`,
        deprecationPolicyUrl: `${origin}/developers#versioning`,
      },
      {
        headers: {
          "cache-control": publicReadCacheControl,
        },
      },
    ),
  );
}

export function OPTIONS(request: Request): Response {
  return apiCorsPreflight(request, "GET, OPTIONS");
}

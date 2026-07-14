import { protectedResourceResponse } from "@/lib/oauth-metadata";
import { oauthCorsPreflight, withOAuthCors } from "@/lib/oauth-http";

export async function GET(request: Request) {
  return withOAuthCors(request, protectedResourceResponse("/api/v1"));
}

export async function OPTIONS(request: Request) {
  return oauthCorsPreflight(request, "GET, OPTIONS");
}

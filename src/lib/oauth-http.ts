import { getAllowedMcpOrigins } from "@/lib/app-url";

const allowedHeaders = "Accept, Content-Type";

export function validateOAuthOrigin(request: Request): Response | undefined {
  const origin = request.headers.get("origin");
  if (!origin || getAllowedMcpOrigins().has(origin)) {
    return undefined;
  }

  return Response.json(
    { error: "invalid_request", error_description: "Origin is not allowed." },
    {
      status: 403,
      headers: { "cache-control": "no-store", vary: "Origin" },
    },
  );
}

export function oauthCorsPreflight(request: Request, methods: string): Response {
  const originFailure = validateOAuthOrigin(request);
  if (originFailure) {
    return originFailure;
  }

  return withOAuthCors(
    request,
    new Response(null, {
      status: 204,
      headers: {
        allow: methods,
        "access-control-allow-methods": methods,
        "access-control-allow-headers": allowedHeaders,
        "access-control-max-age": "86400",
      },
    }),
  );
}

export function withOAuthCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get("origin");
  if (origin && getAllowedMcpOrigins().has(origin)) {
    headers.set("access-control-allow-origin", origin);
  }
  headers.append("vary", "Origin");
  headers.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

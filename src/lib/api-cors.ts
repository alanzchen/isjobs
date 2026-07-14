import { getAllowedMcpOrigins } from "@/lib/app-url";

export function validateApiOrigin(request: Request): Response | undefined {
  const origin = request.headers.get("origin");
  if (!origin || getAllowedMcpOrigins().has(origin)) {
    return undefined;
  }

  return Response.json(
    { error: { code: "invalid_origin", message: "Origin is not allowed." } },
    { status: 403, headers: { "cache-control": "no-store", vary: "Origin" } },
  );
}

export function apiCorsPreflight(request: Request, methods: string): Response {
  const originFailure = validateApiOrigin(request);
  if (originFailure) {
    return originFailure;
  }

  return withApiCors(
    request,
    new Response(null, {
      status: 204,
      headers: {
        allow: methods,
        "access-control-allow-methods": methods,
        "access-control-allow-headers": "Accept, Authorization, Content-Type",
        "access-control-expose-headers": "WWW-Authenticate",
        "access-control-max-age": "86400",
      },
    }),
  );
}

export function withApiCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get("origin");
  if (origin && getAllowedMcpOrigins().has(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-expose-headers", "WWW-Authenticate");
  }
  headers.append("vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

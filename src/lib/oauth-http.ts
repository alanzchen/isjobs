const allowedHeaders = "Accept, Content-Type";

export function oauthCorsPreflight(request: Request, methods: string): Response {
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
  // OAuth public clients may register and exchange tokens from any browser origin.
  if (origin) {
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

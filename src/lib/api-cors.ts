export function apiCorsPreflight(request: Request, methods: string): Response {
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
  // Public bearer-token clients may run on any browser origin.
  if (origin) {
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

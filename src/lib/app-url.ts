export function getAppUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const value = configured || (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
  if (!value) {
    throw new Error("NEXT_PUBLIC_APP_URL is required in production");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be an absolute URL");
  }

  if (url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== "/")) {
    throw new Error("NEXT_PUBLIC_APP_URL must be an origin without credentials, path, query, or fragment");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_APP_URL must use HTTPS in production");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_APP_URL must use HTTP or HTTPS");
  }

  return url.origin;
}

export function getAllowedMcpOrigins(): Set<string> {
  const origins = new Set([getAppUrl()]);
  for (const configured of (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",")) {
    const value = configured.trim();
    if (!value) {
      continue;
    }
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error("MCP_ALLOWED_ORIGINS must contain absolute origins");
    }
    if (
      url.origin !== value ||
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    ) {
      throw new Error("MCP_ALLOWED_ORIGINS must contain exact HTTPS origins in production");
    }
    origins.add(url.origin);
  }
  return origins;
}

import { NextRequest, NextResponse } from "next/server";

import { appendVary, preferredPageType } from "@/lib/content-negotiation";

const ignoredPrefixes = [
  "/.well-known/",
  "/_next/",
  "/_vercel/",
  "/admin",
  "/api",
  "/dashboard",
  "/mcp",
  "/moderation",
  "/oauth",
] as const;

const ignoredPaths = new Set([
  "/favicon.ico",
  "/llms.txt",
  "/manifest.webmanifest",
  "/openapi.json",
  "/robots.txt",
  "/sitemap.xml",
]);

export function proxy(request: NextRequest): NextResponse | Response {
  // Representation negotiation only applies when retrieving a page. Next.js
  // Server Actions POST to the current page with `Accept: text/x-component`;
  // negotiating those requests as HTML/Markdown would reject the action before
  // it reaches the application. Other non-retrieval methods must pass through
  // for the same reason.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next();
  }

  const requestPath = normalizePath(request.nextUrl.pathname);
  if (!isNegotiatedPagePath(requestPath)) {
    return NextResponse.next();
  }

  const canonicalPath = markdownCanonicalPath(requestPath);
  if (canonicalPath !== undefined) {
    return markdownRewrite(request, canonicalPath);
  }

  const selected = preferredPageType(request.headers.get("accept"));
  if (selected === "text/markdown") {
    return markdownRewrite(request, requestPath);
  }

  if (selected === null) {
    return new Response("Not Acceptable\n\nAvailable: text/html, text/markdown\n", {
      status: 406,
      headers: negotiatedHeaders(requestPath, "text/plain; charset=utf-8"),
    });
  }

  const response = NextResponse.next();
  applyNegotiatedHeaders(response.headers, requestPath);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};

function markdownRewrite(request: NextRequest, canonicalPath: string): NextResponse {
  const destination = request.nextUrl.clone();
  destination.pathname = `/.well-known/markdown${canonicalPath === "/" ? "" : canonicalPath}`;
  const response = NextResponse.rewrite(destination);
  applyNegotiatedHeaders(response.headers, canonicalPath);
  return response;
}

function negotiatedHeaders(canonicalPath: string, contentType: string): Headers {
  const headers = new Headers({ "content-type": contentType });
  applyNegotiatedHeaders(headers, canonicalPath);
  return headers;
}

function applyNegotiatedHeaders(headers: Headers, canonicalPath: string): void {
  appendVary(headers, "Accept");
  headers.set(
    "link",
    `<${markdownAlternatePath(canonicalPath)}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/markdown"`,
  );
}

function markdownAlternatePath(canonicalPath: string): string {
  return canonicalPath === "/" ? "/index.md" : `${canonicalPath}.md`;
}

function markdownCanonicalPath(pathname: string): string | undefined {
  if (pathname === "/index.md") return "/";
  if (!pathname.endsWith(".md")) return undefined;
  return normalizePath(pathname.slice(0, -3));
}

function isNegotiatedPagePath(pathname: string): boolean {
  if (ignoredPaths.has(pathname)) return false;
  if (ignoredPrefixes.some((prefix) => (
    prefix.endsWith("/")
      ? pathname.startsWith(prefix)
      : pathname === prefix || pathname.startsWith(`${prefix}/`)
  ))) {
    return false;
  }
  const finalSegment = pathname.split("/").at(-1) ?? "";
  return !finalSegment.includes(".") || pathname.endsWith(".md");
}

function normalizePath(pathname: string): string {
  if (pathname === "/") return pathname;
  const normalized = pathname.replace(/\/+$/, "");
  return normalized || "/";
}

import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { middleware } from "@/middleware";

describe("page content negotiation middleware", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])(
    "passes %s requests through without representation negotiation",
    (method) => {
      const response = middleware(new NextRequest("https://isjobs.test/jobs/new", {
        method,
        headers: {
          accept: "text/x-component",
          "next-action": "synthetic-action-id",
        },
      }));

      expect(response.status).toBe(200);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("x-middleware-rewrite")).toBeNull();
      expect(response.headers.get("vary")).toBeNull();
    },
  );

  it("rewrites a Markdown-preferred canonical page and varies on Accept", () => {
    const response = middleware(new NextRequest("https://isjobs.test/about", {
      headers: { accept: "text/markdown, text/html;q=0.8" },
    }));

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://isjobs.test/.well-known/markdown/about",
    );
    expect(response.headers.get("vary")).toContain("Accept");
    expect(response.headers.get("link")).toContain("</about.md>");
    expect(response.headers.get("link")).toContain("</llms.txt>");
  });

  it("serves explicit Markdown sibling URLs without requiring an Accept header", () => {
    const response = middleware(new NextRequest("https://isjobs.test/index.md"));

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://isjobs.test/.well-known/markdown",
    );
  });

  it("continues to negotiate HEAD requests", () => {
    const response = middleware(new NextRequest("https://isjobs.test/about", {
      method: "HEAD",
      headers: { accept: "text/markdown" },
    }));

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://isjobs.test/.well-known/markdown/about",
    );
    expect(response.headers.get("vary")).toContain("Accept");
  });

  it("returns 406 when a client rejects both available representations", async () => {
    const response = middleware(new NextRequest("https://isjobs.test/", {
      headers: { accept: "application/pdf" },
    }));

    expect(response.status).toBe(406);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("vary")).toContain("Accept");
    await expect(response.text()).resolves.toContain("Available: text/html, text/markdown");
  });

  it("leaves API and machine-readable routes outside page negotiation", () => {
    const response = middleware(new NextRequest("https://isjobs.test/api/v1/jobs", {
      headers: { accept: "text/markdown" },
    }));

    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("vary")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { GET } from "@/app/.well-known/markdown/[[...path]]/route";

describe("negotiated Markdown representation", () => {
  it("serves substantial homepage Markdown with cache-safe negotiation headers", async () => {
    const response = await GET(
      new Request("https://isjobs.test/"),
      { params: Promise.resolve({}) },
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("vary")).toBe("Accept");
    expect(response.headers.get("content-location")).toBe("/");
    expect(body).toMatch(/^# IS Jobs/m);
    expect(body.length).toBeGreaterThan(500);
    expect(body).toContain("https://isjobs.xyz/openapi.json");
  });

  it("returns a real Markdown 404 with recovery links", async () => {
    const response = await GET(
      new Request("https://isjobs.test/missing"),
      { params: Promise.resolve({ path: ["not-a-real-page"] }) },
    );
    const body = await response.text();

    expect(response.status).toBe(404);
    expect(body).toMatch(/^# 404: Page not found/m);
    expect(body).toContain("https://isjobs.xyz/sitemap.xml");
    expect(body).toContain("https://isjobs.xyz/llms.txt");
    expect(body).toContain("https://isjobs.xyz/developers");
  });
});

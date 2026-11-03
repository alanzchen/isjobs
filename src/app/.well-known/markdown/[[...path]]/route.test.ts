import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: (callback: (...args: never[]) => unknown) => callback,
}));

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
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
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

  it("serves negotiated university directory and profile representations", async () => {
    const directoryResponse = await GET(
      new Request("https://isjobs.test/universities"),
      { params: Promise.resolve({ path: ["universities"] }) },
    );
    const directoryBody = await directoryResponse.text();

    expect(directoryResponse.status).toBe(200);
    expect(directoryResponse.headers.get("content-location")).toBe("/universities");
    expect(directoryBody).toContain("# IS Jobs universities");
    expect(directoryBody).toContain("University of Minnesota");

    const profileResponse = await GET(
      new Request("https://isjobs.test/universities/university-of-minnesota"),
      {
        params: Promise.resolve({
          path: ["universities", "university-of-minnesota"],
        }),
      },
    );
    const profileBody = await profileResponse.text();

    expect(profileResponse.status).toBe(200);
    expect(profileResponse.headers.get("content-location")).toBe(
      "/universities/university-of-minnesota",
    );
    expect(profileBody).toContain("# University of Minnesota");
    expect(profileBody).toContain(
      "Research 1: Very High Spending and Doctorate Production",
    );
    expect(profileBody).toContain("## Published job history");
  });
});

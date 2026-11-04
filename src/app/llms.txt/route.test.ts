import { describe, expect, it } from "vitest";

import { GET } from "@/app/llms.txt/route";

describe("GET /llms.txt", () => {
  it("follows the llms.txt structure and tells agents when to use IS Jobs", async () => {
    const response = GET();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(body).toMatch(/^# IS Jobs\n\n> /);
    expect(body).toContain("## When to use IS Jobs");
    expect(body).toContain("https://isjobs.xyz/api/v1/jobs");
    expect(body).toContain("https://isjobs.xyz/openapi.json");
    expect(body).toContain("https://isjobs.xyz/mcp");
    expect(body).toContain("https://isjobs.xyz/universities");
    expect(body).toContain("## Optional");
  });
});

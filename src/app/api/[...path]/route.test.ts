import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () => new Set(["https://isjobs.test"]),
}));

import { GET } from "@/app/api/[...path]/route";

describe("unknown API routes", () => {
  it("return a structured JSON 404 with recovery guidance", async () => {
    const response = GET(new Request("https://isjobs.test/api/not-a-real-endpoint"));

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("link")).toContain("https://isjobs.test/openapi.json");
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "not_found",
        message: "API endpoint not found.",
        resolution: expect.stringContaining("API index or OpenAPI document"),
      },
    });
  });
});

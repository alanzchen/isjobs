import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () => new Set(["https://isjobs.test"]),
}));

import { GET } from "@/app/api/route";

describe("GET /api", () => {
  it("publishes a cacheable, self-describing IS Jobs API index", async () => {
    const response = GET(new Request("https://isjobs.test/api"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("link")).toContain("rel=\"service-desc\"");
    await expect(response.json()).resolves.toEqual({
      name: "IS Jobs API",
      description: expect.stringContaining("require no token"),
      apiVersion: "v1",
      documentationUrl: "https://isjobs.test/developers",
      openapiUrl: "https://isjobs.test/openapi.json",
      jobsUrl: "https://isjobs.test/api/v1/jobs",
      mcpUrl: "https://isjobs.test/mcp",
      authenticationUrl: "https://isjobs.test/dashboard/settings#api-access",
      deprecationPolicyUrl: "https://isjobs.test/developers#versioning",
    });
  });
});

import { describe, expect, it, vi } from "vitest";

import { GET, dynamic } from "@/app/openapi.json/route";
import { getOpenApiDocument } from "@/lib/openapi";

const document = {
  openapi: "3.1.0",
  info: { title: "IS Jobs API", version: "1.0.0" },
};

vi.mock("@/lib/openapi", () => ({
  getOpenApiDocument: vi.fn(() => document),
}));
vi.mock("@/lib/app-url", () => ({
  getAllowedMcpOrigins: () => new Set(["https://client.example"]),
}));

describe("GET /openapi.json", () => {
  it("serves the generated document as cacheable JSON", async () => {
    const response = await GET(
      new Request("https://isjobs.test/openapi.json", {
        headers: { origin: "https://client.example" },
      }),
    );

    expect(dynamic).toBe("force-dynamic");
    expect(getOpenApiDocument).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("access-control-allow-origin")).toBe("https://client.example");
    await expect(response.json()).resolves.toEqual(document);
  });
});

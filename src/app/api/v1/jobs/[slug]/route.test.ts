import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiJobBySlug: vi.fn(),
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () =>
    new Set(["https://isjobs.test", "https://browser-client.example"]),
}));

vi.mock("@/lib/services/jobs", () => ({
  getApiJobBySlug: mocks.getApiJobBySlug,
}));

import { GET, OPTIONS } from "@/app/api/v1/jobs/[slug]/route";
import { ApiError } from "@/lib/api-errors";

const context = {
  params: Promise.resolve({ slug: "assistant-professor-job-1" }),
};

describe("GET /api/v1/jobs/{slug}", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getApiJobBySlug.mockResolvedValue({
      id: "job_1",
      slug: "assistant-professor-job-1",
      status: "published",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      editHistory: [
        {
          kind: "published",
          editedAt: "2026-07-01T00:00:00.000Z",
          changes: [],
        },
      ],
    });
  });

  it("returns one published job and browser CORS headers", async () => {
    const response = await GET(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        headers: { origin: "https://browser-client.example" },
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe("public-jobs");
    await expect(response.json()).resolves.toEqual({
      job: expect.objectContaining({
        id: "job_1",
        permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
        editHistory: [expect.objectContaining({ kind: "published" })],
      }),
    });
    expect(mocks.getApiJobBySlug).toHaveBeenCalledWith("assistant-professor-job-1");
  });

  it("returns a stable API not-found response", async () => {
    mocks.getApiJobBySlug.mockRejectedValue(new ApiError(404, "not_found", "Job not found."));

    const response = await GET(
      new Request("https://isjobs.test/api/v1/jobs/missing-job"),
      { params: Promise.resolve({ slug: "missing-job" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: "not_found", message: "Job not found." },
    });
  });

  it("rejects a foreign browser origin before service work", async () => {
    const response = await GET(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        headers: { origin: "https://foreign.example" },
      }),
      context,
    );

    expect(response.status).toBe(403);
    expect(mocks.getApiJobBySlug).not.toHaveBeenCalled();
  });

  it("advertises the public read method in CORS preflight", async () => {
    const response = await OPTIONS(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "OPTIONS",
        headers: {
          origin: "https://browser-client.example",
          "access-control-request-method": "GET",
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
  });
});

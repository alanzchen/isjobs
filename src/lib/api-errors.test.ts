import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));

import { ApiError, apiErrorResponse } from "@/lib/api-errors";

describe("apiErrorResponse", () => {
  it("adds a machine-actionable resolution to expected failures", async () => {
    const response = apiErrorResponse(new ApiError(404, "not_found", "Job not found."));

    await expect(response.json()).resolves.toEqual({
      error: {
        code: "not_found",
        message: "Job not found.",
        resolution: expect.stringContaining("OpenAPI document"),
      },
    });
  });

  it("tells clients when to retry quota failures", () => {
    const response = apiErrorResponse(
      new ApiError(429, "rate_limited", "Suggestion quota reached."),
    );

    expect(response.headers.get("retry-after")).toBe("3600");
  });
});

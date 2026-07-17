import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () => new Set(["https://isjobs.test"]),
}));
vi.mock("@/lib/api-auth", () => ({
  authenticateApiRequest: vi.fn(async () => ({
    user: { id: "user_1", name: "API User", role: "member" },
    scopes: ["tracker:read", "tracker:write"],
    tokenId: "token_1",
    tokenKind: "personal",
    oauthClientId: null,
  })),
  assertApiScope: vi.fn(),
}));
vi.mock("@/lib/services/tracker", () => ({
  createTrackerApplication: vi.fn(),
  listTrackerApplications: vi.fn(async () => []),
}));

import { GET, POST } from "@/app/api/v1/tracker/applications/route";
import {
  createTrackerApplication,
  listTrackerApplications,
} from "@/lib/services/tracker";

describe("tracker applications REST collection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listTrackerApplications).mockResolvedValue([]);
  });

  it.each([
    ["documented season parameter", "season"],
    ["compatibility seasonSlug parameter", "seasonSlug"],
  ])("forwards the %s as a canonical season filter", async (_label, parameter) => {
    const response = await GET(
      new Request(
        `https://isjobs.test/api/v1/tracker/applications?${parameter}=2026&status=applied`,
      ),
    );

    expect(response.status).toBe(200);
    expect(listTrackerApplications).toHaveBeenCalledWith("user_1", {
      statuses: ["applied"],
      seasonSlug: "2026",
    });
  });

  it("keeps the compatibility all-seasons read when no season is supplied", async () => {
    const response = await GET(
      new Request("https://isjobs.test/api/v1/tracker/applications"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ applications: [], count: 0 });
    expect(listTrackerApplications).toHaveBeenCalledWith("user_1");
  });

  it.each([
    "season=2026-27",
    "season=",
    "season=%2B2026",
    "season=2026&seasonSlug=2025",
  ])("rejects a noncanonical or conflicting season query: %s", async (query) => {
    const response = await GET(
      new Request(`https://isjobs.test/api/v1/tracker/applications?${query}`),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "validation_error" },
    });
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });

  it("passes an external application's optional season through to the service", async () => {
    vi.mocked(createTrackerApplication).mockResolvedValue({
      id: "application_1",
      seasonSlug: "2025",
      seasonName: "2025-26 Job Market",
    } as never);

    const response = await POST(
      new Request("https://isjobs.test/api/v1/tracker/applications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          externalTitle: "External role",
          seasonSlug: "2025",
        }),
      }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      application: {
        id: "application_1",
        seasonSlug: "2025",
        seasonName: "2025-26 Job Market",
      },
    });
    expect(createTrackerApplication).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user_1" }),
      { externalTitle: "External role", seasonSlug: "2025" },
    );
  });
});

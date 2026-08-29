import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticationError: undefined as Error | undefined,
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () =>
    new Set(["https://isjobs.test", "https://browser-client.example"]),
}));
vi.mock("@/lib/api-auth", () => ({
  authenticateApiRequest: vi.fn(async () => {
    if (mocks.authenticationError) throw mocks.authenticationError;
    return {
      user: { id: "user_1", name: "API User", role: "member" },
      scopes: ["jobs:write", "jobs:edit", "tracker:read", "tracker:write"],
      tokenId: "token_1",
      tokenKind: "personal",
      oauthClientId: null,
    };
  }),
  assertApiScope: vi.fn(),
}));
vi.mock("@/lib/services/jobs", () => ({
  listApiJobs: vi.fn(async () => []),
  submitJobForActor: vi.fn(),
  unpublishJobForActor: vi.fn(),
  updateJobForActor: vi.fn(),
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  submitJobEditSuggestion: vi.fn(),
}));
vi.mock("@/lib/services/tracker", () => ({
  createTrackerApplication: vi.fn(),
  createTrackerEvent: vi.fn(),
  deleteTrackerApplication: vi.fn(),
  getTrackerApplication: vi.fn(),
  listTrackerApplications: vi.fn(async () => []),
  listTrackerEvents: vi.fn(async () => []),
  updateTrackerApplication: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import {
  GET as getJobs,
  OPTIONS as optionsJobs,
  POST as postJob,
} from "@/app/api/v1/jobs/route";
import { OPTIONS as optionsJob } from "@/app/api/v1/jobs/[slug]/route";
import { OPTIONS as optionsJobSuggestions } from "@/app/api/v1/jobs/[slug]/suggestions/route";
import {
  GET as getTrackerApplications,
  OPTIONS as optionsTrackerApplications,
} from "@/app/api/v1/tracker/applications/route";
import { OPTIONS as optionsTrackerApplication } from "@/app/api/v1/tracker/applications/[id]/route";
import { GET as getTrackerEvents } from "@/app/api/v1/tracker/applications/[id]/events/route";
import { authenticateApiRequest } from "@/lib/api-auth";
import { ApiError } from "@/lib/api-errors";
import { listApiJobs, submitJobForActor } from "@/lib/services/jobs";
import { listTrackerApplications, listTrackerEvents } from "@/lib/services/tracker";
import { revalidateTag } from "next/cache";

const allowedOrigin = "https://browser-client.example";
const foreignOrigin = "https://foreign.example";
const applicationId = "550e8400-e29b-41d4-a716-446655440030";

describe("REST API browser CORS", () => {
  beforeEach(() => {
    mocks.authenticationError = undefined;
    vi.clearAllMocks();
  });

  it.each([
    ["jobs collection", optionsJobs, "POST", "GET, POST, OPTIONS"],
    ["job", optionsJob, "DELETE", "GET, PATCH, DELETE, OPTIONS"],
    ["job suggestions", optionsJobSuggestions, "POST", "POST, OPTIONS"],
    [
      "tracker collection",
      optionsTrackerApplications,
      "POST",
      "GET, POST, OPTIONS",
    ],
    [
      "tracker application",
      optionsTrackerApplication,
      "PATCH",
      "GET, PATCH, DELETE, OPTIONS",
    ],
  ])(
    "advertises Authorization and the correct methods for the %s preflight",
    async (_name, handler, requestedMethod, expectedMethods) => {
      const response = await handler(
        new Request("https://isjobs.test/api/v1/resource", {
          method: "OPTIONS",
          headers: {
            origin: allowedOrigin,
            "access-control-request-method": requestedMethod,
            "access-control-request-headers": "authorization, content-type",
          },
        }),
      );

      expect(response.status).toBe(204);
      expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
      expect(response.headers.get("access-control-allow-methods")).toBe(expectedMethods);
      expect(response.headers.get("access-control-allow-headers")).toContain("Authorization");
      expect(response.headers.get("vary")).toContain("Origin");
      expect(authenticateApiRequest).not.toHaveBeenCalled();
    },
  );

  it("rejects a foreign job submission Origin before authentication or service work", async () => {
    const response = await postJob(
      new Request("https://isjobs.test/api/v1/jobs", {
        method: "POST",
        headers: { origin: foreignOrigin, "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "invalid_origin",
        message: "Origin is not allowed.",
        resolution: expect.stringContaining("Origin header"),
      },
    });
    expect(authenticateApiRequest).not.toHaveBeenCalled();
    expect(submitJobForActor).not.toHaveBeenCalled();
  });

  it("rejects a foreign tracker Origin before authentication or service work", async () => {
    const response = await getTrackerApplications(
      new Request("https://isjobs.test/api/v1/tracker/applications", {
        headers: { origin: foreignOrigin },
      }),
    );

    expect(response.status).toBe(403);
    expect(authenticateApiRequest).not.toHaveBeenCalled();
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });

  it("adds the configured Origin to a successful public jobs response", async () => {
    const response = await getJobs(
      new Request("https://isjobs.test/api/v1/jobs", {
        headers: { origin: allowedOrigin },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("vary")).toContain("Origin");
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe("public-jobs");
    expect(listApiJobs).toHaveBeenCalledWith({ limit: 50, offset: 0 });
  });

  it("parses repeated and comma-delimited Carnegie research filters", async () => {
    const response = await getJobs(new Request(
      "https://isjobs.test/api/v1/jobs?research=r1&research=r2&researchClassifications=none%2Cunavailable",
      { headers: { origin: allowedOrigin } },
    ));

    expect(response.status).toBe(200);
    expect(listApiJobs).toHaveBeenCalledWith({
      researchClassifications: ["r1", "r2", "none", "unavailable"],
      limit: 50,
      offset: 0,
    });
  });

  it("expires cached public jobs after an API submission", async () => {
    vi.mocked(submitJobForActor).mockResolvedValue({
      id: "job_1",
      slug: "synthetic-job",
    } as never);

    const response = await postJob(
      new Request("https://isjobs.test/api/v1/jobs", {
        method: "POST",
        headers: { origin: allowedOrigin, "content-type": "application/json" },
        body: JSON.stringify({ positionName: "Synthetic job" }),
      }),
    );

    expect(response.status).toBe(201);
    expect(revalidateTag).toHaveBeenCalledWith("public-jobs", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith("public-job:synthetic-job", {
      expire: 0,
    });
  });

  it("adds the configured Origin to tracker bearer-auth errors", async () => {
    mocks.authenticationError = new ApiError(401, "invalid_token", "Bearer token required.");

    const response = await getTrackerApplications(
      new Request("https://isjobs.test/api/v1/tracker/applications", {
        headers: { origin: allowedOrigin },
      }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource/api/v1",
    );
    expect(response.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });

  it("pushes tracker filters and bounded pagination into the service query", async () => {
    const response = await getTrackerApplications(
      new Request(
        "https://isjobs.test/api/v1/tracker/applications?status=applied&limit=25&offset=50",
        { headers: { origin: allowedOrigin } },
      ),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      applications: [],
      count: 0,
      limit: 25,
      offset: 50,
    });
    expect(listTrackerApplications).toHaveBeenCalledWith("user_1", {
      statuses: ["applied"],
      limit: 25,
      offset: 50,
    });
  });

  it("preserves the unpaginated tracker response when pagination is omitted", async () => {
    const response = await getTrackerApplications(
      new Request("https://isjobs.test/api/v1/tracker/applications", {
        headers: { origin: allowedOrigin },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ applications: [], count: 0 });
    expect(listTrackerApplications).toHaveBeenCalledWith("user_1");
  });

  it("fills the missing tracker pagination field after a client opts in", async () => {
    const response = await getTrackerApplications(
      new Request("https://isjobs.test/api/v1/tracker/applications?offset=25", {
        headers: { origin: allowedOrigin },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      applications: [],
      count: 0,
      limit: 100,
      offset: 25,
    });
    expect(listTrackerApplications).toHaveBeenCalledWith("user_1", {
      limit: 100,
      offset: 25,
    });
  });

  it("preserves unpaginated events and adds metadata to requested pages", async () => {
    const unpaginatedResponse = await getTrackerEvents(
      new Request(`https://isjobs.test/api/v1/tracker/applications/${applicationId}/events`, {
        headers: { origin: allowedOrigin },
      }),
      { params: Promise.resolve({ id: applicationId }) },
    );

    expect(unpaginatedResponse.status).toBe(200);
    await expect(unpaginatedResponse.json()).resolves.toEqual({ events: [], count: 0 });
    expect(listTrackerEvents).toHaveBeenLastCalledWith("user_1", applicationId);

    const paginatedResponse = await getTrackerEvents(
      new Request(
        `https://isjobs.test/api/v1/tracker/applications/${applicationId}/events?limit=25`,
        { headers: { origin: allowedOrigin } },
      ),
      { params: Promise.resolve({ id: applicationId }) },
    );

    expect(paginatedResponse.status).toBe(200);
    await expect(paginatedResponse.json()).resolves.toEqual({
      events: [],
      count: 0,
      limit: 25,
      offset: 0,
    });
    expect(listTrackerEvents).toHaveBeenLastCalledWith("user_1", applicationId, {
      limit: 25,
      offset: 0,
    });
  });

  it("rejects invalid tracker pagination before service work", async () => {
    const response = await getTrackerApplications(
      new Request("https://isjobs.test/api/v1/tracker/applications?limit=1000", {
        headers: { origin: allowedOrigin },
      }),
    );

    expect(response.status).toBe(422);
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });
});

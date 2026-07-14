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
      scopes: ["jobs:write", "tracker:read", "tracker:write"],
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
}));
vi.mock("@/lib/services/tracker", () => ({
  createTrackerApplication: vi.fn(),
  createTrackerEvent: vi.fn(),
  deleteTrackerApplication: vi.fn(),
  getTrackerApplication: vi.fn(),
  listTrackerApplications: vi.fn(async () => []),
  listTrackerEvents: vi.fn(),
  updateTrackerApplication: vi.fn(),
}));

import {
  GET as getJobs,
  OPTIONS as optionsJobs,
  POST as postJob,
} from "@/app/api/v1/jobs/route";
import {
  GET as getTrackerApplications,
  OPTIONS as optionsTrackerApplications,
} from "@/app/api/v1/tracker/applications/route";
import { OPTIONS as optionsTrackerApplication } from "@/app/api/v1/tracker/applications/[id]/route";
import { authenticateApiRequest } from "@/lib/api-auth";
import { ApiError } from "@/lib/api-errors";
import { listApiJobs, submitJobForActor } from "@/lib/services/jobs";
import { listTrackerApplications } from "@/lib/services/tracker";

const allowedOrigin = "https://browser-client.example";
const foreignOrigin = "https://foreign.example";

describe("REST API browser CORS", () => {
  beforeEach(() => {
    mocks.authenticationError = undefined;
    vi.clearAllMocks();
  });

  it.each([
    ["jobs collection", optionsJobs, "POST", "GET, POST, OPTIONS"],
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
      error: { code: "invalid_origin", message: "Origin is not allowed." },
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
    expect(listApiJobs).toHaveBeenCalledWith({ limit: 50, offset: 0 });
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
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticationError: undefined as Error | undefined,
  getApiJobBySlug: vi.fn(),
  scopeError: undefined as Error | undefined,
  unpublishJobForActor: vi.fn(),
  updateJobForActor: vi.fn(),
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
      user: { id: "user_1", name: "API User", role: "moderator" },
      scopes: ["jobs:edit"],
      tokenId: "token_1",
      tokenKind: "personal",
      oauthClientId: null,
    };
  }),
  assertApiScope: vi.fn(() => {
    if (mocks.scopeError) throw mocks.scopeError;
  }),
}));

vi.mock("@/lib/services/jobs", () => ({
  getApiJobBySlug: mocks.getApiJobBySlug,
  unpublishJobForActor: mocks.unpublishJobForActor,
  updateJobForActor: mocks.updateJobForActor,
}));
vi.mock("@/lib/vercel-cache", () => ({ invalidateVercelCdnTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { DELETE, GET, OPTIONS, PATCH } from "@/app/api/v1/jobs/[slug]/route";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { ApiError } from "@/lib/api-errors";
import { unpublishJobForActor, updateJobForActor } from "@/lib/services/jobs";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";
import { revalidateTag } from "next/cache";

const context = {
  params: Promise.resolve({ slug: "assistant-professor-job-1" }),
};

describe("/api/v1/jobs/{slug}", () => {
  beforeEach(() => {
    mocks.authenticationError = undefined;
    mocks.scopeError = undefined;
    vi.clearAllMocks();
    mocks.getApiJobBySlug.mockResolvedValue({
      id: "job_1",
      slug: "assistant-professor-job-1",
      applicationUrl: "https://apply.example.edu/jobs/1",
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
    mocks.updateJobForActor.mockResolvedValue({
      id: "job_1",
      slug: "assistant-professor-job-1",
      applicationUrl: "",
      deadline: "2026-11-01",
      status: "published",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      editHistory: [
        {
          kind: "updated",
          editedAt: "2026-07-16T12:00:00.000Z",
          changes: [],
        },
      ],
    });
    mocks.unpublishJobForActor.mockResolvedValue({
      slug: "assistant-professor-job-1",
      status: "archived",
      permalink: null,
      seasonPermalink: "https://isjobs.test/seasons/2026",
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
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe(
      "public-job:assistant-professor-job-1",
    );
    await expect(response.json()).resolves.toEqual({
      job: expect.objectContaining({
        id: "job_1",
        applicationUrl: "https://apply.example.edu/jobs/1",
        permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
        editHistory: [expect.objectContaining({ kind: "published" })],
      }),
    });
    expect(mocks.getApiJobBySlug).toHaveBeenCalledWith("assistant-professor-job-1");
    expect(authenticateApiRequest).not.toHaveBeenCalled();
  });

  it("returns a stable API not-found response", async () => {
    mocks.getApiJobBySlug.mockRejectedValue(new ApiError(404, "not_found", "Job not found."));

    const response = await GET(
      new Request("https://isjobs.test/api/v1/jobs/missing-job"),
      { params: Promise.resolve({ slug: "missing-job" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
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

  it("updates a job with bearer scope and expires public caches", async () => {
    const patch = { applicationUrl: "", deadline: "2026-11-01" };
    const response = await PATCH(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "PATCH",
        headers: {
          origin: "https://browser-client.example",
          "content-type": "application/json",
        },
        body: JSON.stringify(patch),
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
    await expect(response.json()).resolves.toEqual({
      job: expect.objectContaining({
        id: "job_1",
        applicationUrl: "",
        deadline: "2026-11-01",
        editHistory: [expect.objectContaining({ kind: "updated" })],
      }),
    });
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
    expect(assertApiScope).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user_1" }) }),
      "jobs:edit",
    );
    expect(updateJobForActor).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user_1", role: "moderator" }),
      "assistant-professor-job-1",
      patch,
    );
    expect(revalidateTag).toHaveBeenCalledWith("public-jobs", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(
      "public-job:assistant-professor-job-1",
      { expire: 0 },
    );
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith("public-jobs");
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith(
      "public-job:assistant-professor-job-1",
    );
  });

  it("returns a scope-specific bearer challenge before job edit work", async () => {
    mocks.scopeError = new ApiError(
      403,
      "insufficient_scope",
      "The jobs:edit scope is required.",
      undefined,
      "jobs:edit",
    );

    const response = await PATCH(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deadline: "2026-11-01" }),
      }),
      context,
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="jobs:edit"');
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    expect(updateJobForActor).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("unpublishes a job with bearer scope and expires public caches", async () => {
    const response = await DELETE(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "DELETE",
        headers: { origin: "https://browser-client.example" },
      }),
      context,
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
    expect(assertApiScope).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: "user_1" }) }),
      "jobs:edit",
    );
    expect(unpublishJobForActor).toHaveBeenCalledWith(
      expect.objectContaining({ id: "user_1", role: "moderator" }),
      "assistant-professor-job-1",
    );
    expect(revalidateTag).toHaveBeenCalledWith("public-jobs", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(
      "public-job:assistant-professor-job-1",
      { expire: 0 },
    );
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith("public-jobs");
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith(
      "public-job:assistant-professor-job-1",
    );
  });

  it("requires jobs:edit before unpublishing", async () => {
    mocks.scopeError = new ApiError(
      403,
      "insufficient_scope",
      "The jobs:edit scope is required.",
      undefined,
      "jobs:edit",
    );

    const response = await DELETE(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "DELETE",
      }),
      context,
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="jobs:edit"');
    expect(unpublishJobForActor).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("does not expire caches when unpublishing fails", async () => {
    mocks.unpublishJobForActor.mockRejectedValue(
      new ApiError(403, "forbidden", "You do not have permission to unpublish this job."),
    );

    const response = await DELETE(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "DELETE",
      }),
      context,
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "forbidden",
        message: "You do not have permission to unpublish this job.",
      },
    });
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("requires a valid bearer token before checking edit scope", async () => {
    mocks.authenticationError = new ApiError(
      401,
      "invalid_token",
      "A valid bearer token is required.",
    );

    const response = await PATCH(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deadline: "2026-11-01" }),
      }),
      context,
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(assertApiScope).not.toHaveBeenCalled();
    expect(updateJobForActor).not.toHaveBeenCalled();
  });

  it("returns stable edit conflicts without expiring caches", async () => {
    mocks.updateJobForActor.mockRejectedValue(
      new ApiError(409, "duplicate_job", "This job appears to already exist."),
    );

    const response = await PATCH(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://example.edu/jobs/duplicate" }),
      }),
      context,
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "duplicate_job",
        message: "This job appears to already exist.",
      },
    });
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("rejects a foreign edit Origin before authentication or service work", async () => {
    const response = await PATCH(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "PATCH",
        headers: {
          origin: "https://foreign.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ deadline: "2026-11-01" }),
      }),
      context,
    );

    expect(response.status).toBe(403);
    expect(authenticateApiRequest).not.toHaveBeenCalled();
    expect(updateJobForActor).not.toHaveBeenCalled();
  });

  it("advertises public reads and authenticated mutations in CORS preflight", async () => {
    const response = await OPTIONS(
      new Request("https://isjobs.test/api/v1/jobs/assistant-professor-job-1", {
        method: "OPTIONS",
        headers: {
          origin: "https://browser-client.example",
          "access-control-request-method": "PATCH",
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toBe(
      "GET, PATCH, DELETE, OPTIONS",
    );
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
  });
});

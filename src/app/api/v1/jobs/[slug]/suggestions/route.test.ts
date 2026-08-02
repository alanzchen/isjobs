import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticationError: undefined as Error | undefined,
  scopes: ["jobs:suggest"] as string[],
  scopeError: undefined as Error | undefined,
  submitJobEditSuggestion: vi.fn(),
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
}));
vi.mock("@/lib/api-auth", () => ({
  authenticateApiRequest: vi.fn(async () => {
    if (mocks.authenticationError) throw mocks.authenticationError;
    return {
      user: {
        id: "550e8400-e29b-41d4-a716-446655440010",
        name: "Suggestion Agent",
        role: "member",
        createdAt: "2026-07-01T00:00:00.000Z",
        updatedAt: "2026-07-01T00:00:00.000Z",
      },
      scopes: mocks.scopes,
      tokenId: "550e8400-e29b-41d4-a716-446655440020",
      tokenKind: "personal",
      oauthClientId: null,
    };
  }),
  assertApiScope: vi.fn(() => {
    if (mocks.scopeError) throw mocks.scopeError;
  }),
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  submitJobEditSuggestion: mocks.submitJobEditSuggestion,
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/vercel-cache", () => ({ invalidateVercelCdnTag: vi.fn() }));

import { OPTIONS, POST } from "@/app/api/v1/jobs/[slug]/suggestions/route";
import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { ApiError } from "@/lib/api-errors";
import { submitJobEditSuggestion } from "@/lib/services/job-suggestions";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";
import { revalidateTag } from "next/cache";

const context = {
  params: Promise.resolve({ slug: "assistant-professor-example-university-job-1" }),
};

const input = {
  changes: {
    postedOn: "2026-07-15",
    tenureTrack: "non_tenure_track",
  },
  rationale: "The employer posting supplies the date and appointment track.",
  evidence: [
    {
      url: "https://example.edu/careers/123",
      title: "Official employer posting",
      quote: "Posted July 15, 2026.",
    },
  ],
  confidence: 0.94,
  externalId: "audit-example-123-v1",
};

describe("POST /api/v1/jobs/{slug}/suggestions", () => {
  beforeEach(() => {
    mocks.authenticationError = undefined;
    mocks.scopes = ["jobs:suggest"];
    mocks.scopeError = undefined;
    vi.clearAllMocks();
    mocks.submitJobEditSuggestion.mockResolvedValue({
      id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
      jobSlug: "assistant-professor-example-university-job-1",
      status: "pending",
      submittedAt: "2026-07-28T07:00:00.000Z",
      permalink:
        "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
    });
  });

  it("creates a private suggestion receipt with the dedicated bearer scope", async () => {
    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            origin: "https://browser-client.example",
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://browser-client.example",
    );
    await expect(response.json()).resolves.toEqual({
      suggestion: {
        id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
        jobSlug: "assistant-professor-example-university-job-1",
        status: "pending",
        submittedAt: "2026-07-28T07:00:00.000Z",
        permalink:
          "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
      },
    });
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
    expect(assertApiScope).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenId: "550e8400-e29b-41d4-a716-446655440020",
      }),
      "jobs:suggest",
    );
    expect(submitJobEditSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({
          id: "550e8400-e29b-41d4-a716-446655440010",
        }),
        tokenKind: "personal",
      }),
      "assistant-professor-example-university-job-1",
      input,
    );
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("does not let jobs:edit substitute for jobs:suggest", async () => {
    mocks.scopes = ["jobs:edit"];
    mocks.scopeError = new ApiError(
      403,
      "insufficient_scope",
      "The jobs:suggest scope is required.",
      undefined,
      "jobs:suggest",
    );

    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('scope="jobs:suggest"');
    expect(response.headers.get("www-authenticate")).toContain(
      'error="insufficient_scope"',
    );
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
  });

  it("requires bearer authentication before checking the suggestion scope", async () => {
    mocks.authenticationError = new ApiError(
      401,
      "invalid_token",
      "A valid bearer token is required.",
    );

    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(assertApiScope).not.toHaveBeenCalled();
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
  });

  it("allows an arbitrary browser origin for authenticated suggestions", async () => {
    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            origin: "https://foreign.example",
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://foreign.example",
    );
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
    expect(submitJobEditSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ id: expect.any(String) }) }),
      "assistant-professor-example-university-job-1",
      input,
    );
  });

  it("rejects malformed JSON before suggestion service work", async () => {
    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-type": "application/json",
          },
          body: "{",
        },
      ),
      context,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "invalid_json" },
    });
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
  });

  it("rejects non-JSON request bodies before suggestion service work", async () => {
    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-type": "text/plain",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(415);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "unsupported_media_type" },
    });
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
  });

  it("rejects oversized request bodies before suggestion service work", async () => {
    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-length": String(128 * 1024 + 1),
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "payload_too_large" },
    });
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
  });

  it.each([
    [409, "duplicate_suggestion"],
    [409, "idempotency_conflict"],
    [422, "suggestion_no_effect"],
    [429, "rate_limited"],
  ])("preserves the %i %s service error contract", async (status, code) => {
    mocks.submitJobEditSuggestion.mockRejectedValue(
      new ApiError(status, code, `Synthetic ${code} error.`),
    );

    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({
      error: { code, message: `Synthetic ${code} error.` },
    });
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(invalidateVercelCdnTag).not.toHaveBeenCalled();
  });

  it("keeps private suggestion payloads out of unexpected-error logs", async () => {
    const error = Object.assign(new Error("private database detail"), {
      detail:
        'Failing row includes rationale "private rationale" and https://private.example/evidence',
    });
    mocks.submitJobEditSuggestion.mockRejectedValue(error);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const response = await POST(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "POST",
          headers: {
            authorization: "Bearer token",
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
        },
      ),
      context,
    );
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toMatchObject({
      error: {
        code: "internal_error",
        message: "An unexpected error occurred.",
      },
      requestId: expect.any(String),
    });
    expect(consoleError).toHaveBeenCalledWith(
      "Unexpected API failure",
      {
        requestId: body.requestId,
        errorName: "Error",
      },
    );
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      "private rationale",
    );
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      "private.example",
    );
    consoleError.mockRestore();
  });

  it("advertises only suggestion creation in CORS preflight", async () => {
    const response = await OPTIONS(
      new Request(
        "https://isjobs.test/api/v1/jobs/assistant-professor-example-university-job-1/suggestions",
        {
          method: "OPTIONS",
          headers: {
            origin: "https://browser-client.example",
            "access-control-request-method": "POST",
          },
        },
      ),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toBe(
      "POST, OPTIONS",
    );
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "Authorization",
    );
  });
});

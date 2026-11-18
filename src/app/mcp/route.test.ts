import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticationError: undefined as Error | undefined,
  principal: {
    user: {
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "MCP User",
      role: "member",
      createdAt: "2026-07-01T00:00:00.000Z",
      updatedAt: "2026-07-01T00:00:00.000Z",
    },
    scopes: ["jobs:read", "tracker:read"],
    tokenId: "550e8400-e29b-41d4-a716-446655440020",
    tokenKind: "personal",
    oauthClientId: null,
  },
}));

const expectedToolScopes = {
  search_jobs: "jobs:read",
  get_job: "jobs:read",
  suggest_job_edits: "jobs:suggest",
  submit_job: "jobs:write",
  update_job: "jobs:edit",
  unpublish_job: "jobs:edit",
  list_tracker: "tracker:read",
  get_tracker_application: "tracker:read",
  create_tracker_application: "tracker:write",
  update_tracker_application: "tracker:write",
  delete_tracker_application: "tracker:write",
  list_tracker_events: "tracker:read",
  add_tracker_event: "tracker:write",
} as const;

vi.mock("@/lib/api-auth", () => ({
  authenticateApiRequest: vi.fn(async () => {
    if (mocks.authenticationError) {
      throw mocks.authenticationError;
    }
    return mocks.principal;
  }),
  assertApiScope: vi.fn((principal, scope) => {
    if (!principal.scopes.includes(scope)) {
      throw Object.assign(new Error(`The ${scope} scope is required.`), {
        status: 403,
        code: "insufficient_scope",
        requiredScope: scope,
      });
    }
  }),
}));
vi.mock("@/lib/api-errors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-errors")>();

  return {
    ...actual,
    apiErrorResponse: vi.fn((error: unknown, options?: { resource?: string }) =>
      Response.json(
        {
          error: {
            code: error && typeof error === "object" && "code" in error ? error.code : "unauthorized",
            message: error instanceof Error ? error.message : "Bearer authentication is required.",
          },
        },
        {
          status: error && typeof error === "object" && "status" in error && typeof error.status === "number"
            ? error.status
            : 401,
          headers: {
            "www-authenticate": `Bearer resource_metadata="https://isjobs.test/.well-known/oauth-protected-resource/${options?.resource}"${error && typeof error === "object" && "requiredScope" in error ? `, scope="${error.requiredScope}"` : ""}`,
          },
        },
      ),
    ),
  };
});
vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
  getAllowedMcpOrigins: () => new Set(["https://isjobs.test"]),
}));
vi.mock("@/lib/services/jobs", () => ({
  getApiJobBySlug: vi.fn(),
  listApiJobs: vi.fn(),
  submitJobForActor: vi.fn(),
  unpublishJobForActor: vi.fn(async (_user: unknown, slug: string) => ({
    slug,
    status: "archived",
    permalink: null,
    seasonPermalink: "https://isjobs.test/seasons/2026",
  })),
  updateJobForActor: vi.fn(async (
    _user: unknown,
    slug: string,
    changes: { deadline?: string },
  ) => ({
    id: "job_1",
    slug,
    positionName: "Updated Assistant Professor",
    university: "Example University",
    deadline: changes.deadline,
    permalink: `https://isjobs.test/jobs/${slug}`,
    status: "published",
    editHistory: [],
  })),
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  submitJobEditSuggestion: vi.fn(),
}));
vi.mock("@/lib/services/tracker", () => ({
  createTrackerApplication: vi.fn(),
  createTrackerEvent: vi.fn(),
  deleteTrackerApplication: vi.fn(),
  getTrackerApplication: vi.fn(),
  listTrackerApplications: vi.fn(),
  listTrackerEvents: vi.fn(),
  updateTrackerApplication: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { authenticateApiRequest } from "@/lib/api-auth";
import { apiErrorResponse } from "@/lib/api-errors";
import { DELETE, GET, OPTIONS, POST, supportsMcpResourceLinks } from "@/app/mcp/route";
import {
  listApiJobs,
  submitJobForActor,
  unpublishJobForActor,
  updateJobForActor,
} from "@/lib/services/jobs";
import { submitJobEditSuggestion } from "@/lib/services/job-suggestions";
import {
  deleteTrackerApplication,
  listTrackerApplications,
} from "@/lib/services/tracker";
import { revalidateTag } from "next/cache";

describe("/mcp Streamable HTTP route", () => {
  beforeEach(() => {
    mocks.authenticationError = undefined;
    mocks.principal.scopes = ["jobs:read", "tracker:read"];
    vi.clearAllMocks();
    vi.mocked(submitJobEditSuggestion).mockResolvedValue({
      id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
      jobSlug: "assistant-professor-example-university-job-1",
      status: "pending",
      submittedAt: "2026-07-28T07:00:00.000Z",
      permalink:
        "https://isjobs.test/jobs/assistant-professor-example-university-job-1",
    });
  });

  it("authenticates and negotiates an MCP initialization as a JSON response", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "route-test", version: "1.0.0" },
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: expect.any(String),
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "isjobs", version: "1.10.0" },
      },
    });
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
  });

  it.each([undefined, "1"])("cancels oversized MCP streams with Content-Length %s before transport execution", async (contentLength) => {
    let chunksRead = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksRead += 1;
        controller.enqueue(new Uint8Array(32 * 1024).fill(32));
      },
      cancel,
    }, { highWaterMark: 0 });
    const headers = mcpRequest({}).headers;
    if (contentLength !== undefined) headers.set("content-length", contentLength);
    const request = new Request("https://isjobs.test/mcp", {
      method: "POST", headers, body, duplex: "half",
    } as RequestInit);

    const response = await POST(request);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "payload_too_large" } });
    expect(chunksRead).toBe(9);
    expect(cancel).toHaveBeenCalledOnce();
    expect(listApiJobs).not.toHaveBeenCalled();
  });

  it("accepts valid MCP JSON with UTF-8 bytes split across chunks", async () => {
    const text = JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: {
        protocolVersion: "2025-11-25", capabilities: {},
        clientInfo: { name: "Synthetic 界 client", version: "1.0.0" },
      },
    });
    const bytes = new TextEncoder().encode(text);
    const splitAt = new TextEncoder().encode(text.slice(0, text.indexOf("界"))).byteLength + 1;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, splitAt));
        controller.enqueue(bytes.slice(splitAt));
        controller.close();
      },
    });
    const request = new Request("https://isjobs.test/mcp", {
      method: "POST", headers: mcpRequest({}).headers, body, duplex: "half",
    } as RequestInit);

    const response = await POST(request);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ id: 1, result: { serverInfo: { name: "isjobs" } } });
  });

  it.each(["malformed", "unreadable"])("preserves the SDK JSON-RPC parse error for %s bodies", async (kind) => {
    const body = kind === "malformed"
      ? "{"
      : new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error("synthetic read failure")); } });
    const request = new Request("https://isjobs.test/mcp", {
      method: "POST", headers: mcpRequest({}).headers, body, duplex: "half",
    } as RequestInit);

    const response = await POST(request);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      jsonrpc: "2.0", id: null,
      error: { code: -32700, message: "Parse error: Invalid JSON" },
    });
  });

  it.each([
    ["accept", "text/plain", 406],
    ["content-type", "text/plain", 415],
  ])("keeps SDK %s validation for malformed JSON", async (header, value, status) => {
    const headers = mcpRequest({}).headers;
    headers.set(header, value);
    const response = await POST(new Request("https://isjobs.test/mcp", { method: "POST", headers, body: "{" }));

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ jsonrpc: "2.0", id: null, error: { code: -32000 } });
  });

  it("serves tool discovery and read-scoped tool calls in stateless follow-up requests", async () => {
    const listResponse = await POST(
      mcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    );
    const listBody = await listResponse.json();
    expect(listResponse.status).toBe(200);
    const listedTools = listBody.result.tools as Array<{
      name: string;
      securitySchemes?: unknown;
      _meta?: { securitySchemes?: unknown };
    }>;
    expect(listedTools.map((tool) => tool.name)).toEqual(Object.keys(expectedToolScopes));
    for (const [name, scope] of Object.entries(expectedToolScopes)) {
      const securitySchemes = [{ type: "oauth2", scopes: [scope] }];
      expect(listedTools.find((tool) => tool.name === name)).toMatchObject({
        securitySchemes,
        _meta: { securitySchemes },
      });
    }

    const callResponse = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "search_jobs", arguments: {} },
      }),
    );
    const callBody = await callResponse.json();
    expect(callResponse.status).toBe(200);
    expect(callBody.result).toMatchObject({
      content: [expect.objectContaining({ type: "text" })],
    });
  });

  it("returns an MCP scope-upgrade challenge for database reads without jobs:read", async () => {
    mocks.principal.scopes = ["tracker:read"];

    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "search_jobs", arguments: {} },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("jobs:read")],
        },
      },
    });
    expect(listApiJobs).not.toHaveBeenCalled();
  });

  it("emits resource links only for protocol versions that define them", () => {
    expect(supportsMcpResourceLinks("2025-11-25")).toBe(true);
    expect(supportsMcpResourceLinks("2025-06-18")).toBe(true);
    expect(supportsMcpResourceLinks("2025-03-26")).toBe(false);
    expect(supportsMcpResourceLinks(null)).toBe(false);
  });

  it("rejects JSON-RPC batches for current MCP protocol versions", async () => {
    const response = await POST(
      mcpRequest([
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      ]),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "invalid_request",
        message: expect.stringContaining("batching is not supported"),
      },
    });
  });

  it("caps legacy JSON-RPC batches before transport fan-out", async () => {
    const batch = Array.from({ length: 11 }, (_, index) => ({
      jsonrpc: "2.0",
      id: index + 1,
      method: "tools/list",
      params: {},
    }));

    const response = await POST(
      mcpRequest(batch, { "mcp-protocol-version": "2025-03-26" }),
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "payload_too_large",
        message: "Legacy MCP batches may contain at most 10 messages.",
      },
    });
  });

  it("caps aggregate database search work in a legacy batch", async () => {
    const batch = Array.from({ length: 3 }, (_, index) => ({
      jsonrpc: "2.0",
      id: index + 1,
      method: "tools/call",
      params: { name: "search_jobs", arguments: {} },
    }));

    const response = await POST(
      mcpRequest(batch, { "mcp-protocol-version": "2025-03-26" }),
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "payload_too_large",
        message: "An MCP request may search at most 1000 job rows in aggregate.",
      },
    });
  });

  it("returns the MCP OAuth challenge when bearer authentication fails", async () => {
    mocks.authenticationError = new Error("Missing bearer token");

    const response = await POST(mcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list" }));

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource/mcp",
    );
    expect(apiErrorResponse).toHaveBeenCalledWith(mocks.authenticationError, { resource: "mcp" });
  });

  it("returns a jobs:write MCP challenge before invoking submit_job", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "submit_job",
          arguments: {
            positionName: "Assistant Professor",
            university: "Example University",
            url: "https://example.edu/jobs/1",
            applicationUrl: "https://apply.example.edu/jobs/1",
            type: ["Assistant Professor"],
            tenureTrack: "tenure_track",
            deadline: "2026-10-01",
            deadlineIsPriority: true,
            postedOn: "2026-04-15",
            region: "North America",
          },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("jobs:write")],
        },
      },
    });
    expect(submitJobForActor).not.toHaveBeenCalled();
  });

  it("returns a jobs:edit challenge before invoking update_job", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "update_job",
          arguments: {
            slug: "assistant-professor-example-university-job-1",
            deadline: "2026-11-01",
          },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("jobs:edit")],
        },
      },
    });
    expect(updateJobForActor).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("returns a jobs:suggest challenge before invoking suggest_job_edits", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "suggest_job_edits",
          arguments: {
            slug: "assistant-professor-example-university-job-1",
            changes: { postedOn: "2026-07-15" },
            rationale: "The employer posting supplies the original posting date.",
            evidence: [
              {
                url: "https://example.edu/jobs/1",
                title: "Official employer posting",
              },
            ],
          },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("jobs:suggest")],
        },
      },
    });
    expect(submitJobEditSuggestion).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("returns a tracker:read MCP challenge before invoking list_tracker", async () => {
    mocks.principal.scopes = ["jobs:read"];

    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "list_tracker",
          arguments: {},
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("tracker:read")],
        },
      },
    });
    expect(listTrackerApplications).not.toHaveBeenCalled();
  });

  it("returns a tracker:write MCP challenge before invoking delete_tracker_application", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "delete_tracker_application",
          arguments: {
            applicationId: "550e8400-e29b-41d4-a716-446655440030",
          },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("tracker:write")],
        },
      },
    });
    expect(deleteTrackerApplication).not.toHaveBeenCalled();
  });

  it("routes suggest_job_edits without invalidating public job caches", async () => {
    mocks.principal.scopes = ["jobs:suggest"];
    const slug = "assistant-professor-example-university-job-1";
    const suggestionInput = {
      changes: { postedOn: "2026-07-15" },
      rationale: "The employer posting supplies the original posting date.",
      evidence: [
        {
          url: "https://example.edu/jobs/1",
          title: "Official employer posting",
        },
      ],
      externalId: "audit-example-1-v1",
    };

    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "suggest_job_edits",
          arguments: { slug, ...suggestionInput },
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result).toMatchObject({
      structuredContent: {
        result: {
          id: "663978ce-8267-4f05-a4ab-2b8fd1836956",
          jobSlug: slug,
          status: "pending",
        },
      },
    });
    expect(submitJobEditSuggestion).toHaveBeenCalledWith(
      mocks.principal,
      slug,
      {
        ...suggestionInput,
        evidence: [
          {
            ...suggestionInput.evidence[0],
            quote: "",
          },
        ],
      },
    );
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("routes update_job and invalidates public job caches after success", async () => {
    mocks.principal.scopes = ["jobs:edit"];
    const slug = "assistant-professor-example-university-job-1";

    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "update_job",
          arguments: { slug, deadline: "2026-11-01" },
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result).toMatchObject({
      structuredContent: {
        result: {
          slug,
          deadline: "2026-11-01",
          status: "published",
        },
      },
    });
    expect(updateJobForActor).toHaveBeenCalledWith(
      mocks.principal.user,
      slug,
      { deadline: "2026-11-01" },
    );
    expect(revalidateTag).toHaveBeenCalledWith("public-jobs", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(`public-job:${slug}`, { expire: 0 });
  });

  it("returns a jobs:edit challenge before invoking unpublish_job", async () => {
    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "unpublish_job",
          arguments: { slug: "assistant-professor-example-university-job-1" },
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("www-authenticate")).toBeNull();
    await expect(response.json()).resolves.toMatchObject({
      result: {
        isError: true,
        _meta: {
          "mcp/www_authenticate": [mcpScopeChallenge("jobs:edit")],
        },
      },
    });
    expect(unpublishJobForActor).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("routes unpublish_job and invalidates public job caches after success", async () => {
    mocks.principal.scopes = ["jobs:edit"];
    const slug = "assistant-professor-example-university-job-1";

    const response = await POST(
      mcpRequest({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: {
          name: "unpublish_job",
          arguments: { slug },
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.result).toMatchObject({
      structuredContent: {
        result: {
          slug,
          status: "archived",
          permalink: null,
        },
      },
    });
    expect(unpublishJobForActor).toHaveBeenCalledWith(mocks.principal.user, slug);
    expect(revalidateTag).toHaveBeenCalledWith("public-jobs", { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(`public-job:${slug}`, { expire: 0 });
  });

  it("rejects a foreign Origin before authentication", async () => {
    const request = mcpRequest(
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { origin: "https://evil.example" },
    );

    const response = await POST(request);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "invalid_origin",
        message: "Origin is not allowed.",
        resolution: expect.stringContaining("Origin header"),
      },
    });
    expect(authenticateApiRequest).not.toHaveBeenCalled();
  });

  it("allows an absent or exact application Origin and advertises MCP preflight headers", async () => {
    const response = await OPTIONS(
      new Request("https://isjobs.test/mcp", {
        method: "OPTIONS",
        headers: { origin: "https://isjobs.test" },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://isjobs.test");
    expect(response.headers.get("access-control-allow-methods")).toBe("POST, OPTIONS");
    expect(response.headers.get("access-control-allow-headers")).toContain("Authorization");
    expect(response.headers.get("access-control-allow-headers")).toContain(
      "MCP-Protocol-Version",
    );
    expect(response.headers.get("access-control-expose-headers")).toContain("WWW-Authenticate");
    expect(authenticateApiRequest).not.toHaveBeenCalled();
  });

  it.each([
    ["GET", GET],
    ["DELETE", DELETE],
  ])("requires authentication before returning 405 for %s", async (method, handler) => {
    const response = await handler(
      new Request("https://isjobs.test/mcp", {
        method,
        headers: { authorization: "Bearer token" },
      }),
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST, OPTIONS");
    expect(authenticateApiRequest).toHaveBeenCalledOnce();
  });
});

function mcpRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://isjobs.test/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      authorization: "Bearer token",
      "content-type": "application/json",
      "mcp-protocol-version": "2025-11-25",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function mcpScopeChallenge(scope: string): string {
  return [
    'Bearer resource_metadata="https://isjobs.test/.well-known/oauth-protected-resource/mcp"',
    `scope="${scope}"`,
    'error="insufficient_scope"',
    `error_description="The ${scope} scope is required."`,
  ].join(", ");
}

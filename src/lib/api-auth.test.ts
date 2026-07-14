import { beforeEach, describe, expect, it, vi } from "vitest";

const tokenRecord = vi.hoisted(() => ({ value: undefined as Record<string, unknown> | undefined }));

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/db/queries", () => ({
  findApiTokenByHash: vi.fn(async () => tokenRecord.value),
}));

import { assertApiScope, authenticateApiRequest } from "@/lib/api-auth";
import { findApiTokenByHash } from "@/lib/db/queries";
import type { ApiScope } from "@/lib/domain";

describe("API bearer authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tokenRecord.value = undefined;
  });

  it("rejects missing and unknown bearer tokens", async () => {
    await expect(authenticateApiRequest(new Request("https://isjobs.test/api/v1/jobs"))).rejects.toMatchObject({
      status: 401,
      code: "invalid_token",
    });
    await expect(
      authenticateApiRequest(
        new Request("https://isjobs.test/api/v1/jobs", {
          headers: { authorization: `Bearer isj_pat_${"a".repeat(43)}` },
        }),
      ),
    ).rejects.toMatchObject({ status: 401, code: "invalid_token" });
    expect(findApiTokenByHash).toHaveBeenCalledWith(expect.stringMatching(/^[a-f0-9]{64}$/));
  });

  it("accepts the case-insensitive Bearer authentication scheme", async () => {
    tokenRecord.value = makeToken();

    await expect(
      authenticateApiRequest(
        new Request("https://isjobs.test/api/v1/jobs", {
          headers: { authorization: `bearer isj_pat_${"a".repeat(43)}` },
        }),
      ),
    ).resolves.toMatchObject({ tokenKind: "personal" });
  });

  it("binds OAuth access tokens to the requested resource", async () => {
    tokenRecord.value = makeToken({ tokenKind: "oauth_access", resource: "https://isjobs.test/mcp" });

    await expect(
      authenticateApiRequest(
        new Request("https://isjobs.test/api/v1/tracker/applications?returnTo=/mcp", {
          headers: { authorization: `Bearer isj_oauth_${"a".repeat(43)}` },
        }),
      ),
    ).rejects.toMatchObject({ status: 401, code: "invalid_token" });

    await expect(
      authenticateApiRequest(
        new Request("https://isjobs.test/mcp", {
          headers: { authorization: `Bearer isj_oauth_${"a".repeat(43)}` },
        }),
      ),
    ).resolves.toMatchObject({ user: { id: "user_1" }, tokenKind: "oauth_access" });
  });

  it("returns a scope-specific forbidden error", () => {
    expect(() => assertApiScope(makePrincipal(["tracker:read"]), "tracker:write")).toThrow(
      expect.objectContaining({ status: 403, code: "insufficient_scope", requiredScope: "tracker:write" }),
    );
  });
});

function makeToken(overrides: Record<string, unknown> = {}) {
  return {
    id: "token_1",
    userId: "user_1",
    name: "Token",
    tokenPrefix: "isj_oauth_abc",
    tokenKind: "personal",
    scopes: ["tracker:read"],
    oauthClientId: null,
    resource: null,
    expiresAt: "2026-08-01T00:00:00.000Z",
    lastUsedAt: null,
    revokedAt: null,
    createdAt: "2026-07-01T00:00:00.000Z",
    user: {
      id: "user_1",
      name: "API User",
      role: "member",
      createdAt: "2026-07-01T00:00:00.000Z",
      updatedAt: "2026-07-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

function makePrincipal(scopes: ApiScope[]) {
  const token = makeToken();
  return {
    user: { ...token.user, role: token.user.role as "member" },
    scopes,
    tokenId: token.id,
    tokenKind: "personal" as const,
    oauthClientId: null,
  };
}

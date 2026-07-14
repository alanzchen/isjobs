import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: {
    id: "550e8400-e29b-41d4-a716-446655440001",
    name: "Token User",
    role: "member" as const,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  },
}));

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(async () => mocks.user) }));
vi.mock("@/lib/db/queries", () => ({
  insertApiToken: vi.fn(async (input) => ({
    id: "550e8400-e29b-41d4-a716-446655440002",
    userId: input.userId,
    name: input.name,
    tokenPrefix: input.tokenPrefix,
    tokenKind: "personal",
    scopes: input.scopes,
    oauthClientId: null,
    resource: null,
    expiresAt: input.expiresAt.toISOString(),
    lastUsedAt: null,
    revokedAt: null,
    createdAt: "2026-07-14T00:00:00.000Z",
  })),
  listApiTokensForUser: vi.fn(async () => []),
  revokeApiToken: vi.fn(async () => true),
}));

import { insertApiToken, revokeApiToken } from "@/lib/db/queries";
import { DELETE } from "@/app/api/v1/tokens/[id]/route";
import { POST } from "@/app/api/v1/tokens/route";

describe("personal API-token routes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns the raw token once while persisting only its SHA-256 hash", async () => {
    const response = await POST(
      new Request("https://isjobs.test/api/v1/tokens", {
        method: "POST",
        headers: { origin: "https://isjobs.test", "content-type": "application/json" },
        body: JSON.stringify({
          name: "Research script",
          scopes: ["tracker:read"],
          expiresInDays: 30,
        }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.token).toMatch(/^isj_pat_[A-Za-z0-9_-]{43}$/);
    expect(body.credential).not.toHaveProperty("tokenHash");
    expect(insertApiToken).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mocks.user.id,
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        tokenPrefix: expect.stringMatching(/^isj_pat_/),
        scopes: ["tracker:read"],
      }),
    );
    expect(JSON.stringify(vi.mocked(insertApiToken).mock.calls[0][0])).not.toContain(body.token);
  });

  it("rejects cross-origin token creation before persistence", async () => {
    const response = await POST(
      new Request("https://isjobs.test/api/v1/tokens", {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: JSON.stringify({ name: "Bad", scopes: ["tracker:read"], expiresInDays: 30 }),
      }),
    );

    expect(response.status).toBe(403);
    expect(insertApiToken).not.toHaveBeenCalled();
  });

  it("revokes only a session user's token and returns no secret-bearing body", async () => {
    const tokenId = "550e8400-e29b-41d4-a716-446655440002";
    const response = await DELETE(
      new Request(`https://isjobs.test/api/v1/tokens/${tokenId}`, {
        method: "DELETE",
        headers: { origin: "https://isjobs.test" },
      }),
      { params: Promise.resolve({ id: tokenId }) },
    );

    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(revokeApiToken).toHaveBeenCalledWith(tokenId, mocks.user.id);
  });
});

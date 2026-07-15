import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OAuthAuthorizationCodeRecord, OAuthClientRecord } from "@/lib/db/types";
import { pkceChallenge } from "@/lib/token-crypto";

const db = vi.hoisted(() => ({
  client: undefined as OAuthClientRecord | undefined,
  code: undefined as OAuthAuthorizationCodeRecord | undefined,
  refresh: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/db/queries", () => ({
  exchangeOAuthAuthorizationCode: vi.fn(async (input) =>
    db.code && input.codeChallenge === db.code.codeChallenge ? db.code : undefined,
  ),
  findOAuthClient: vi.fn(async () => db.client),
  insertOAuthAuthorizationCode: vi.fn(),
  insertOAuthClient: vi.fn(async (input) => ({
    ...input,
    grantTypes: ["authorization_code", "refresh_token"],
    tokenEndpointAuthMethod: "none",
    createdAt: "2026-07-14T00:00:00.000Z",
    updatedAt: "2026-07-14T00:00:00.000Z",
  })),
  revokeApiTokenByHash: vi.fn(),
  revokeOAuthRefreshTokenByHash: vi.fn(),
  rotateOAuthRefreshToken: vi.fn(async () => db.refresh),
}));

import {
  approveAuthorizationRequest,
  exchangeOAuthToken,
  OAuthError,
  registerOAuthClient,
  validateAuthorizationRequest,
} from "@/lib/oauth";
import {
  exchangeOAuthAuthorizationCode,
  insertOAuthAuthorizationCode,
} from "@/lib/db/queries";

const verifier = "a".repeat(43);
const client: OAuthClientRecord = {
  clientId: "isj_client_1234567890abcdef",
  clientName: "Test MCP client",
  redirectUris: ["http://127.0.0.1:4567/callback"],
  grantTypes: ["authorization_code", "refresh_token"],
  tokenEndpointAuthMethod: "none",
  createdAt: "2026-07-14T00:00:00.000Z",
  updatedAt: "2026-07-14T00:00:00.000Z",
};

describe("OAuth authorization server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.client = client;
    db.code = undefined;
    db.refresh = undefined;
  });

  it("validates an exact client redirect, S256 challenge, scopes, and resource", async () => {
    const request = await validateAuthorizationRequest(authorizationInput());

    expect(request.client).toEqual(client);
    expect(request.scopes).toEqual(["jobs:read", "tracker:read", "tracker:write"]);
  });

  it("issues a hashed one-time authorization code and preserves state", async () => {
    const redirect = await approveAuthorizationRequest(
      "550e8400-e29b-41d4-a716-446655440000",
      authorizationInput(),
    );

    const url = new URL(redirect);
    expect(url.origin + url.pathname).toBe(client.redirectUris[0]);
    expect(url.searchParams.get("code")).toMatch(/^isj_code_/);
    expect(url.searchParams.get("state")).toBe("opaque-state");
    expect(insertOAuthAuthorizationCode).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: client.clientId,
        codeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        codeChallenge: pkceChallenge(verifier),
        resource: "https://isjobs.test/mcp",
      }),
    );
  });

  it("consumes a code and issues opaque access and refresh tokens only after PKCE succeeds", async () => {
    db.code = {
      codeHash: "a".repeat(64),
      clientId: client.clientId,
      userId: "550e8400-e29b-41d4-a716-446655440000",
      redirectUri: client.redirectUris[0],
      codeChallenge: pkceChallenge(verifier),
      scopes: ["tracker:read"],
      resource: "https://isjobs.test/mcp",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      createdAt: new Date().toISOString(),
    };

    const response = await exchangeOAuthToken(
      new URLSearchParams({
        grant_type: "authorization_code",
        code: "isj_code_secret",
        client_id: client.clientId,
        redirect_uri: client.redirectUris[0],
        code_verifier: verifier,
        resource: "https://isjobs.test/mcp",
      }),
    );

    expect(response).toMatchObject({
      access_token: expect.stringMatching(/^isj_oauth_/),
      refresh_token: expect.stringMatching(/^isj_refresh_/),
      token_type: "Bearer",
      scope: "tracker:read",
      resource: "https://isjobs.test/mcp",
    });
    expect(exchangeOAuthAuthorizationCode).toHaveBeenCalledWith(
      expect.objectContaining({
        codeHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        accessTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        refreshTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
  });

  it("rejects a wrong PKCE verifier after atomically consuming the code", async () => {
    db.code = {
      codeHash: "a".repeat(64),
      clientId: client.clientId,
      userId: "550e8400-e29b-41d4-a716-446655440000",
      redirectUri: client.redirectUris[0],
      codeChallenge: pkceChallenge(verifier),
      scopes: ["tracker:read"],
      resource: "https://isjobs.test/mcp",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      createdAt: new Date().toISOString(),
    };

    await expect(
      exchangeOAuthToken(
        new URLSearchParams({
          grant_type: "authorization_code",
          code: "isj_code_secret",
          client_id: client.clientId,
          redirect_uri: client.redirectUris[0],
          code_verifier: "b".repeat(43),
        }),
      ),
    ).rejects.toMatchObject({ code: "invalid_grant" });
    expect(exchangeOAuthAuthorizationCode).toHaveBeenCalledOnce();
  });

  it("allows HTTPS and loopback redirects but rejects insecure remote redirects", async () => {
    await expect(
      registerOAuthClient({
        client_name: "Unsafe client",
        redirect_uris: ["http://example.com/callback"],
      }),
    ).rejects.toBeInstanceOf(OAuthError);

    await expect(
      registerOAuthClient({
        client_name: "Loopback client",
        redirect_uris: ["http://localhost:9876/callback"],
      }),
    ).resolves.toMatchObject({ clientName: "Loopback client" });
  });
});

function authorizationInput(): Record<string, string> {
  return {
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: client.redirectUris[0],
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: "S256",
    scope: "jobs:read tracker:read tracker:write tracker:read",
    state: "opaque-state",
    resource: "https://isjobs.test/mcp",
  };
}

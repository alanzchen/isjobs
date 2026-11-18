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
  readOAuthFormRequest,
  readOAuthJsonRequest,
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

describe.each([
  ["form", "application/x-www-form-urlencoded", readOAuthFormRequest],
  ["JSON", "application/json", readOAuthJsonRequest],
] as const)("OAuth %s request body", (_name, contentType, readBody) => {
  it.each([
    ["missing", undefined],
    ["understated", "1"],
  ])("cancels an oversized chunked body with %s Content-Length", async (_label, contentLength) => {
    const source = oauthStreamRequest(
      contentType,
      Array.from({ length: 8 }, () => new Uint8Array(32 * 1024).fill(32)),
      typeof contentLength === "string" ? { "content-length": contentLength } : {},
    );

    await expect(readBody(source.request)).rejects.toMatchObject({
      name: "OAuthError",
      code: "invalid_request",
      status: 413,
    });
    expect(source.cancel).toHaveBeenCalledOnce();
    expect(source.chunksRead()).toBe(3);
  });
});

describe("OAuth request body parsing", () => {
  it("decodes a JSON value whose UTF-8 bytes span streamed chunks", async () => {
    const source = utf8OAuthRequest("application/json", '{"client_name":"Example🙂界"}');

    await expect(readOAuthJsonRequest(source.request)).resolves.toEqual({ client_name: "Example🙂界" });
    expect(source.cancel).not.toHaveBeenCalled();
  });

  it("decodes a form value whose UTF-8 bytes span streamed chunks", async () => {
    const source = utf8OAuthRequest("application/x-www-form-urlencoded", "client_name=Example🙂界");

    const form = await readOAuthFormRequest(source.request);
    expect(form.get("client_name")).toBe("Example🙂界");
    expect(source.cancel).not.toHaveBeenCalled();
  });

  it("preserves the invalid_client_metadata response for malformed JSON", async () => {
    const request = new Request("https://example.test/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });

    await expect(readOAuthJsonRequest(request)).rejects.toMatchObject({
      name: "OAuthError",
      code: "invalid_client_metadata",
      status: 400,
      message: "The request body must contain valid JSON.",
    });
  });

  it("preserves the JSON error contract when its request stream fails", async () => {
    const failure = new Error("synthetic read failure");

    await expect(readOAuthJsonRequest(failingOAuthRequest("application/json", failure))).rejects.toMatchObject({
      name: "OAuthError",
      code: "invalid_client_metadata",
      status: 400,
    });
  });

  it("propagates the original form request stream failure", async () => {
    const failure = new Error("synthetic read failure");

    await expect(readOAuthFormRequest(failingOAuthRequest("application/x-www-form-urlencoded", failure)))
      .rejects.toBe(failure);
  });
});

function oauthStreamRequest(
  contentType: string,
  chunks: Uint8Array[],
  headers: Record<string, string> = {},
) {
  let chunksRead = 0;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[chunksRead];
      if (chunk) {
        chunksRead += 1;
        controller.enqueue(chunk);
      } else {
        controller.close();
      }
    },
    cancel,
  }, { highWaterMark: 0 });
  return {
    request: new Request("https://example.test/oauth/body", {
      method: "POST",
      headers: { "content-type": contentType, ...headers },
      body,
      duplex: "half",
    } as RequestInit),
    chunksRead: () => chunksRead,
    cancel,
  };
}

function utf8OAuthRequest(contentType: string, text: string) {
  const bytes = new TextEncoder().encode(text);
  const emojiStart = bytes.indexOf(0xf0);
  return oauthStreamRequest(contentType, [
    bytes.slice(0, emojiStart + 1),
    bytes.slice(emojiStart + 1, emojiStart + 3),
    bytes.slice(emojiStart + 3),
  ]);
}

function failingOAuthRequest(contentType: string, failure: Error): Request {
  return new Request("https://example.test/oauth/body", {
    method: "POST",
    headers: { "content-type": contentType },
    body: new ReadableStream<Uint8Array>({
      pull(controller) { controller.error(failure); },
    }, { highWaterMark: 0 }),
    duplex: "half",
  } as RequestInit);
}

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

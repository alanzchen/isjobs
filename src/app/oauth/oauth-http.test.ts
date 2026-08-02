import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  consumeAuthRateLimit: vi.fn(async () => true),
  exchangeOAuthAuthorizationCode: vi.fn(),
  findOAuthClient: vi.fn(),
  insertOAuthAuthorizationCode: vi.fn(),
  insertOAuthClient: vi.fn(),
  revokeApiTokenByHash: vi.fn(),
  revokeOAuthRefreshTokenByHash: vi.fn(),
  rotateOAuthRefreshToken: vi.fn(),
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
}));
vi.mock("@/lib/db/queries", () => db);
vi.mock("@/lib/passkey-http", () => ({ clientAddress: () => "192.0.2.1" }));

import {
  OPTIONS as registerOptions,
  POST as registerPost,
} from "@/app/oauth/register/route";
import {
  OPTIONS as revokeOptions,
  POST as revokePost,
} from "@/app/oauth/revoke/route";
import {
  OPTIONS as tokenOptions,
  POST as tokenPost,
} from "@/app/oauth/token/route";

const allowedOrigin = "https://desktop-client.example";
const foreignOrigin = "https://attacker.example";

describe("OAuth browser HTTP access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["registration", registerOptions],
    ["token", tokenOptions],
    ["revocation", revokeOptions],
  ])("answers an allowed %s preflight with explicit CORS policy", async (_name, handler) => {
    const response = await handler(preflightRequest("https://isjobs.test/oauth/token"));

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("access-control-allow-headers")).toContain("Content-Type");
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it.each([
    ["registration", registerPost, "application/json", "{}", "invalid_client_metadata"],
    [
      "token",
      tokenPost,
      "application/x-www-form-urlencoded",
      "grant_type=refresh_token",
      "invalid_request",
    ],
    [
      "revocation",
      revokePost,
      "application/x-www-form-urlencoded",
      "token=opaque",
      "invalid_request",
    ],
  ])(
    "allows an arbitrary Origin to make an OAuth %s request",
    async (_name, handler, contentType, body, expectedError) => {
      const response = await handler(
        new Request("https://isjobs.test/oauth/token", {
          method: "POST",
          headers: { "content-type": contentType, origin: foreignOrigin },
          body,
        }),
      );

      expect(response.status).toBe(400);
      expect(response.headers.get("access-control-allow-origin")).toBe(foreignOrigin);
      await expect(response.json()).resolves.toMatchObject({ error: expectedError });
    },
  );

  it("registers a public client without consuming an IP rate limit", async () => {
    db.insertOAuthClient.mockResolvedValueOnce({
      clientId: "isj_client_1234567890abcdef",
      clientName: "Gemini Spark",
      redirectUris: ["https://gemini.google.com/oauth/callback"],
      grantTypes: ["authorization_code", "refresh_token"],
      tokenEndpointAuthMethod: "none",
      createdAt: "2026-08-02T00:00:00.000Z",
      updatedAt: "2026-08-02T00:00:00.000Z",
    });

    const response = await registerPost(
      new Request("https://isjobs.test/oauth/register", {
        method: "POST",
        headers: { "content-type": "application/json", origin: foreignOrigin },
        body: JSON.stringify({
          client_name: "Gemini Spark",
          redirect_uris: ["https://gemini.google.com/oauth/callback"],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("access-control-allow-origin")).toBe(foreignOrigin);
    await expect(response.json()).resolves.toMatchObject({
      client_id: "isj_client_1234567890abcdef",
      client_name: "Gemini Spark",
    });
    expect(db.consumeAuthRateLimit).not.toHaveBeenCalled();
  });

  it("adds CORS headers to token endpoint error responses", async () => {
    const response = await tokenPost(
      new Request("https://isjobs.test/oauth/token", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: allowedOrigin,
        },
        body: "grant_type=unknown",
      }),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ error: "unsupported_grant_type" });
  });

  it.each([
    ["authorization server", () => import("@/app/.well-known/oauth-authorization-server/route")],
    ["MCP protected resource", () => import("@/app/.well-known/oauth-protected-resource/mcp/route")],
  ])("exposes %s metadata to an allowed browser Origin", async (_name, loadRoute) => {
    const route = (await loadRoute()) as unknown as MetadataRoute;
    const request = new Request("https://isjobs.test/.well-known/oauth-protected-resource/mcp", {
      headers: { origin: allowedOrigin },
    });

    const response = await route.GET(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it.each([
    ["authorization server", () => import("@/app/.well-known/oauth-authorization-server/route")],
    ["MCP protected resource", () => import("@/app/.well-known/oauth-protected-resource/mcp/route")],
  ])("answers %s metadata preflights", async (_name, loadRoute) => {
    const route = (await loadRoute()) as unknown as MetadataRoute;

    expect(route.OPTIONS).toBeTypeOf("function");
    if (!route.OPTIONS) {
      return;
    }
    const response = await route.OPTIONS(
      preflightRequest("https://isjobs.test/.well-known/oauth-protected-resource/mcp", "GET"),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(allowedOrigin);
    expect(response.headers.get("access-control-allow-methods")).toContain("GET");
  });
});

type MetadataRoute = {
  GET(request: Request): Response | Promise<Response>;
  OPTIONS?(request: Request): Response | Promise<Response>;
};

function preflightRequest(url: string, method = "POST"): Request {
  return new Request(url, {
    method: "OPTIONS",
    headers: {
      origin: allowedOrigin,
      "access-control-request-method": method,
      "access-control-request-headers": "content-type",
    },
  });
}

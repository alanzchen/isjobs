import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OAuthAuthorizationCodeRecord, OAuthClientRecord } from "@/lib/db/types";
import { pkceChallenge } from "@/lib/token-crypto";

const db = vi.hoisted(() => ({
  client: undefined as OAuthClientRecord | undefined,
  grant: undefined as OAuthAuthorizationCodeRecord | undefined,
}));

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/db/queries", () => ({
  exchangeOAuthAuthorizationCode: vi.fn(async () => db.grant),
  findOAuthClient: vi.fn(async (clientId: string) =>
    db.client?.clientId === clientId ? db.client : undefined,
  ),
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
  rotateOAuthRefreshToken: vi.fn(),
}));

import {
  authorizationErrorRedirect,
  exchangeOAuthToken,
  OAuthError,
  registerOAuthClient,
  validateAuthorizationRequest,
} from "@/lib/oauth";
import {
  exchangeOAuthAuthorizationCode,
  findOAuthClient,
  insertOAuthClient,
} from "@/lib/db/queries";

const verifier = "a".repeat(43);
const client: OAuthClientRecord = {
  clientId: "isj_client_1234567890abcdef",
  clientName: "Interop client",
  redirectUris: ["http://127.0.0.1/callback"],
  grantTypes: ["authorization_code", "refresh_token"],
  tokenEndpointAuthMethod: "none",
  createdAt: "2026-07-14T00:00:00.000Z",
  updatedAt: "2026-07-14T00:00:00.000Z",
};

describe("OAuth interoperability boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.client = client;
    db.grant = undefined;
  });

  it("accepts standard dynamic-registration scope and ignores unpersisted metadata", async () => {
    await expect(
      registerOAuthClient({
        client_name: "Desktop MCP client",
        redirect_uris: ["http://127.0.0.1/callback"],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: "tracker:read tracker:write",
        client_uri: "https://client.example",
        software_id: "desktop-mcp",
        software_version: "2.1.0",
        contacts: ["security@client.example"],
      }),
    ).resolves.toMatchObject({ clientName: "Desktop MCP client" });

    expect(insertOAuthClient).toHaveBeenCalledWith({
      clientId: expect.stringMatching(/^isj_client_/),
      clientName: "Desktop MCP client",
      redirectUris: ["http://127.0.0.1/callback"],
    });
  });

  it("allows an ephemeral port for an otherwise exact registered loopback redirect", async () => {
    const request = await validateAuthorizationRequest(
      authorizationInput({ redirect_uri: "http://127.0.0.1:49152/callback" }),
    );

    expect(request.redirect_uri).toBe("http://127.0.0.1:49152/callback");
    expect(request.client).toEqual(client);
  });

  it("does not relax path or query matching while allowing a loopback port", async () => {
    await expect(
      validateAuthorizationRequest(
        authorizationInput({ redirect_uri: "http://127.0.0.1:49152/other" }),
      ),
    ).rejects.toMatchObject({ code: "invalid_request" });

    await expect(
      validateAuthorizationRequest(
        authorizationInput({ redirect_uri: "http://127.0.0.1:49152/callback?extra=1" }),
      ),
    ).rejects.toMatchObject({ code: "invalid_request" });
  });

  it("redirects authorization errors only for a validated client and redirect URI", async () => {
    const target = await authorizationErrorRedirect(
      authorizationInput({
        redirect_uri: "http://127.0.0.1:49152/callback",
        state: "opaque state/+",
      }),
      new OAuthError("invalid_scope", "Unsupported permission."),
    );

    const url = new URL(target!);
    expect(url.origin + url.pathname).toBe("http://127.0.0.1:49152/callback");
    expect(url.searchParams.get("error")).toBe("invalid_scope");
    expect(url.searchParams.get("error_description")).toBe("Unsupported permission.");
    expect(url.searchParams.get("state")).toBe("opaque state/+");
  });

  it.each([
    ["unknown client", { client_id: "isj_client_unknown00000000" }],
    ["unregistered redirect", { redirect_uri: "https://attacker.example/callback" }],
    ["ambiguous redirect", { redirect_uri: [client.redirectUris[0], "https://attacker.example/callback"] }],
  ])("does not redirect an authorization error for an %s", async (_name, override) => {
    const input = { ...authorizationInput(), ...override };

    await expect(
      authorizationErrorRedirect(input, new OAuthError("invalid_request", "Invalid request.")),
    ).resolves.toBeUndefined();
  });

  it.each(["client_id", "scope", "state"])(
    "rejects a duplicated %s authorization parameter",
    async (name) => {
      const input: Record<string, string | string[]> = authorizationInput();
      input[name] = [input[name] as string, input[name] as string];

      await expect(validateAuthorizationRequest(input)).rejects.toMatchObject({
        code: "invalid_request",
      });
      expect(findOAuthClient).not.toHaveBeenCalled();
    },
  );

  it.each(["grant_type", "code", "client_id", "code_verifier"])(
    "rejects a duplicated %s token parameter before exchanging a code",
    async (name) => {
      const form = authorizationCodeForm();
      form.append(name, form.get(name)!);

      await expect(exchangeOAuthToken(form)).rejects.toMatchObject({ code: "invalid_request" });
      expect(exchangeOAuthAuthorizationCode).not.toHaveBeenCalled();
    },
  );

  it("permits an omitted redirect_uri at the token endpoint", async () => {
    db.grant = authorizationGrant();
    const form = authorizationCodeForm();
    form.delete("redirect_uri");

    await expect(exchangeOAuthToken(form)).resolves.toMatchObject({
      access_token: expect.stringMatching(/^isj_oauth_/),
      refresh_token: expect.stringMatching(/^isj_refresh_/),
      token_type: "Bearer",
      scope: "tracker:read",
    });
    expect(exchangeOAuthAuthorizationCode).toHaveBeenCalledOnce();
  });
});

function authorizationInput(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: client.redirectUris[0],
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: "S256",
    scope: "tracker:read",
    state: "opaque-state",
    resource: "https://isjobs.test/mcp",
    ...overrides,
  };
}

function authorizationCodeForm(): URLSearchParams {
  return new URLSearchParams({
    grant_type: "authorization_code",
    code: "isj_code_secret",
    client_id: client.clientId,
    redirect_uri: client.redirectUris[0],
    code_verifier: verifier,
  });
}

function authorizationGrant(): OAuthAuthorizationCodeRecord {
  return {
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
}

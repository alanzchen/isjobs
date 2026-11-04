import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/revoke/route";
import { getCurrentUser } from "@/lib/auth";
import {
  finishPasskeyManagementAuthentication,
  PasskeyAuthError,
  revokePasskey,
} from "@/lib/passkey-auth";
import { verifyPasswordCredentialForAccount } from "@/lib/password-auth";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: {} }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => {
  class MockPasskeyAuthError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  }
  return {
    finishPasskeyManagementAuthentication: vi.fn(),
    PasskeyAuthError: MockPasskeyAuthError,
    revokePasskey: vi.fn(),
  };
});
vi.mock("@/lib/password-auth", () => ({
  verifyPasswordCredentialForAccount: vi.fn(),
  PasswordAuthError: class PasswordAuthError extends Error {},
}));

describe("passkey revocation route", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-16T12:00:00.000Z",
    updatedAt: "2026-07-16T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(verifyPasswordCredentialForAccount).mockResolvedValue(9);
    vi.mocked(finishPasskeyManagementAuthentication).mockResolvedValue(9);
    vi.mocked(revokePasskey).mockResolvedValue();
  });

  it("proves the current password and revokes an opaque body credential ID", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ revoked: true });
    expect(verifyPasswordCredentialForAccount).toHaveBeenCalledWith(
      user.id,
      "current horse battery staple",
      "203.0.113.10",
    );
    expect(revokePasskey).toHaveBeenCalledWith(user, "credential-id", 9);
  });

  it("accepts a user-scoped passkey assertion as the factor proof", async () => {
    const proof = authenticationResponse("proof-credential");

    const response = await POST(request({}, { credentialId: "credential-id", response: proof }));

    expect(response.status).toBe(200);
    expect(finishPasskeyManagementAuthentication).toHaveBeenCalledWith(proof, user);
    expect(verifyPasswordCredentialForAccount).not.toHaveBeenCalled();
    expect(revokePasskey).toHaveBeenCalledWith(user, "credential-id", 9);
  });

  it("requires an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(revokePasskey).not.toHaveBeenCalled();
  });

  it("returns the same safe response for an unavailable credential", async () => {
    vi.mocked(revokePasskey).mockRejectedValue(
      new PasskeyAuthError("Unable to revoke that passkey", 404),
    );

    const response = await POST(request());

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ message: "Unable to revoke that passkey" });
  });

  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
  ])("rejects a %s Origin before checking proof", async (_label, origin) => {
    const response = await POST(request({ origin }));

    expect(response.status).toBe(403);
    expect(verifyPasswordCredentialForAccount).not.toHaveBeenCalled();
    expect(revokePasskey).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type", async () => {
    const response = await POST(request({ "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    expect(revokePasskey).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/revoke", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    expect(revokePasskey).not.toHaveBeenCalled();
  });
});

function authenticationResponse(id: string) {
  return {
    id,
    rawId: id,
    response: {
      clientDataJSON: "client-data",
      authenticatorData: "authenticator-data",
      signature: "signature",
      userHandle: "user-handle",
    },
    type: "public-key" as const,
    clientExtensionResults: {},
  };
}

function request(
  headers: Record<string, string | undefined> = {},
  body: unknown = {
    credentialId: "credential-id",
    currentPassword: "current horse battery staple",
  },
): Request {
  const normalizedHeaders = Object.fromEntries(
    Object.entries({
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "cf-connecting-ip": "203.0.113.10",
      ...headers,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return new Request("http://localhost/api/auth/passkey/revoke", {
    method: "POST",
    headers: normalizedHeaders,
    body: JSON.stringify(body),
  });
}

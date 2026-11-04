import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/add/options/route";
import { getCurrentUser } from "@/lib/auth";
import {
  beginPasskeyAddition,
  finishPasskeyManagementAuthentication,
} from "@/lib/passkey-auth";
import { verifyPasswordCredentialForAccount } from "@/lib/password-auth";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: {} }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => ({
  beginPasskeyAddition: vi.fn(),
  finishPasskeyManagementAuthentication: vi.fn(),
  PasskeyAuthError: class PasskeyAuthError extends Error {},
}));
vi.mock("@/lib/password-auth", () => ({
  verifyPasswordCredentialForAccount: vi.fn(),
  PasswordAuthError: class PasswordAuthError extends Error {},
}));

describe("add passkey options route", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-15T12:00:00.000Z",
    updatedAt: "2026-07-15T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(beginPasskeyAddition).mockResolvedValue({ challenge: "challenge" } as never);
    vi.mocked(finishPasskeyManagementAuthentication).mockResolvedValue(7);
    vi.mocked(verifyPasswordCredentialForAccount).mockResolvedValue(7);
  });

  it("binds options to the signed-in user", async () => {
    const response = await POST(request({ "cf-connecting-ip": "203.0.113.10" }));

    expect(response.status).toBe(200);
    expect(verifyPasswordCredentialForAccount).toHaveBeenCalledWith(
      user.id,
      "current horse battery staple",
      "203.0.113.10",
    );
    expect(beginPasskeyAddition).toHaveBeenCalledWith(
      user,
      "Work laptop",
      7,
      "203.0.113.10",
    );
  });

  it("accepts a user-scoped passkey assertion as the factor proof", async () => {
    const proof = authenticationResponse("existing-passkey");

    const response = await POST(request({}, { name: "Work laptop", response: proof }));

    expect(response.status).toBe(200);
    expect(finishPasskeyManagementAuthentication).toHaveBeenCalledWith(proof, user);
    expect(verifyPasswordCredentialForAccount).not.toHaveBeenCalled();
    expect(beginPasskeyAddition).toHaveBeenCalledWith(
      user,
      "Work laptop",
      7,
      "203.0.113.10",
    );
  });

  it("does not start a ceremony without an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: "Sign in to add a passkey." });
    expect(beginPasskeyAddition).not.toHaveBeenCalled();
  });

  it("rejects an invalid name before starting a ceremony", async () => {
    const response = await POST(
      request({}, { name: " ", currentPassword: "current horse battery staple" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Unable to add a passkey to this account",
    });
    expect(beginPasskeyAddition).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
  ])("rejects a %s Origin before checking factor proof", async (_label, origin) => {
    const response = await POST(request({ origin }));

    expect(response.status).toBe(403);
    expect(verifyPasswordCredentialForAccount).not.toHaveBeenCalled();
    expect(beginPasskeyAddition).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type", async () => {
    const response = await POST(request({ "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    await expect(response.json()).resolves.toEqual({
      message: "Content-Type must be application/json.",
    });
  });

  it("rejects malformed JSON safely", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/add/options", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "The request body must contain valid JSON.",
    });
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
    name: "Work laptop",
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
  return new Request("http://localhost/api/auth/passkey/add/options", {
    method: "POST",
    headers: normalizedHeaders,
    body: JSON.stringify(body),
  });
}

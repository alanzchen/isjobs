import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/password/add/route";
import { getCurrentUser } from "@/lib/auth";
import { finishPasskeyManagementAuthentication } from "@/lib/passkey-auth";
import {
  addPasswordCredentialToAccount,
  PasswordAuthError,
} from "@/lib/password-auth";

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
  };
});
vi.mock("@/lib/password-auth", () => {
  class MockPasswordAuthError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    addPasswordCredentialToAccount: vi.fn(),
    PasswordAuthError: MockPasswordAuthError,
  };
});

describe("add password credential route", () => {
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
    vi.mocked(finishPasskeyManagementAuthentication).mockResolvedValue(4);
    vi.mocked(addPasswordCredentialToAccount).mockResolvedValue();
  });

  it("requires passkey proof and passes its generation into atomic credential addition", async () => {
    const response = await POST(
      request({
        username: "  Maya.Chen  ",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
        response: authenticationResponse(),
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      added: true,
      redirectTo: "/dashboard/settings/sign-in?added=password",
    });
    expect(finishPasskeyManagementAuthentication).toHaveBeenCalledWith(
      authenticationResponse(),
      user,
    );
    expect(addPasswordCredentialToAccount).toHaveBeenCalledWith(
      user.id,
      {
        username: "maya.chen",
        password: "correct horse battery staple",
      },
      4,
      "203.0.113.10",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects the old session-only request before adding a credential", async () => {
    const response = await POST(
      request({
        username: "maya.chen",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Unable to add a username and password",
    });
    expect(finishPasskeyManagementAuthentication).not.toHaveBeenCalled();
    expect(addPasswordCredentialToAccount).not.toHaveBeenCalled();
  });

  it("returns field errors without echoing credential values", async () => {
    const response = await POST(
      request({
        username: "_bad_",
        password: "too short",
        confirmPassword: "different replacement",
        response: authenticationResponse(),
      }),
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toMatchObject({
      message: "Check the highlighted fields and try again.",
      fieldErrors: {
        username: expect.any(String),
        password: expect.any(String),
        confirmPassword: expect.any(String),
      },
    });
    expect(JSON.stringify(body)).not.toContain("too short");
    expect(JSON.stringify(body)).not.toContain("different replacement");
    expect(finishPasskeyManagementAuthentication).not.toHaveBeenCalled();
    expect(addPasswordCredentialToAccount).not.toHaveBeenCalled();
  });

  it("fails closed when the factor-derived account generation is stale", async () => {
    vi.mocked(addPasswordCredentialToAccount).mockRejectedValue(
      new PasswordAuthError(
        "account-changed",
        "Unable to add a username and password. Refresh and try again.",
      ),
    );

    const response = await POST(
      request({
        username: "maya.chen",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
        response: authenticationResponse(),
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Unable to add a username and password. Refresh and try again.",
    });
  });

  it("does not accept an unauthenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request({}));

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(finishPasskeyManagementAuthentication).not.toHaveBeenCalled();
    expect(addPasswordCredentialToAccount).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
  ])("rejects a %s Origin before consuming passkey proof", async (_label, origin) => {
    const response = await POST(
      request(
        {
          username: "maya.chen",
          password: "correct horse battery staple",
          confirmPassword: "correct horse battery staple",
          response: authenticationResponse(),
        },
        { origin },
      ),
    );

    expect(response.status).toBe(403);
    expect(finishPasskeyManagementAuthentication).not.toHaveBeenCalled();
    expect(addPasswordCredentialToAccount).not.toHaveBeenCalled();
  });

  it("rejects malformed or non-JSON input before consuming passkey proof", async () => {
    const nonJson = await POST(
      request({}, { "content-type": "text/plain" }),
    );
    expect(nonJson.status).toBe(415);

    const malformed = await POST(
      new Request("http://localhost/api/auth/passkey/password/add", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: "{",
      }),
    );
    expect(malformed.status).toBe(400);
    expect(finishPasskeyManagementAuthentication).not.toHaveBeenCalled();
    expect(addPasswordCredentialToAccount).not.toHaveBeenCalled();
  });
});

function authenticationResponse() {
  return {
    id: "credential-id",
    rawId: "credential-id",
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
  body: unknown,
  headers: Record<string, string | undefined> = {},
): Request {
  const normalizedHeaders = Object.fromEntries(
    Object.entries({
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "cf-connecting-ip": "203.0.113.10",
      ...headers,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return new Request("http://localhost/api/auth/passkey/password/add", {
    method: "POST",
    headers: normalizedHeaders,
    body: JSON.stringify(body),
  });
}

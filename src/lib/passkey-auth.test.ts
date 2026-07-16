import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";

import {
  beginPasskeyAddition,
  beginPasskeyAuthentication,
  beginPasskeyManagementAuthentication,
  beginPasskeyRegistration,
  consumeCeremony,
  createCeremony,
  finishPasskeyAuthentication,
  finishPasskeyAddition,
  finishPasskeyManagementAuthentication,
  finishPasskeyRegistration,
  PasskeyAuthError,
  revokePasskey,
} from "@/lib/passkey-auth";
import { issueSession } from "@/lib/auth";
import {
  consumeWebAuthnChallenge,
  consumeAuthRateLimit,
  createPasskeyUser,
  deleteAuthRateLimit,
  findPasskeyCredential,
  findPasswordCredentialForUser,
  insertPasskeyCredentialForUser,
  listPasskeyCredentialDescriptorsForUser,
  revokePasskeyCredentialForUser,
  storeWebAuthnChallenge,
  updatePasskeyCredential,
} from "@/lib/db/queries";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

vi.mock("@simplewebauthn/server", () => ({
  generateAuthenticationOptions: vi.fn(),
  generateRegistrationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ issueSession: vi.fn() }));

vi.mock("@/lib/db/queries", () => ({
  consumeAuthRateLimit: vi.fn(),
  consumeWebAuthnChallenge: vi.fn(),
  createPasskeyUser: vi.fn(),
  deleteAuthRateLimit: vi.fn(),
  findPasskeyCredential: vi.fn(),
  findPasswordCredentialForUser: vi.fn(),
  insertPasskeyCredentialForUser: vi.fn(),
  listPasskeyCredentialDescriptorsForUser: vi.fn(),
  revokePasskeyCredentialForUser: vi.fn(),
  storeWebAuthnChallenge: vi.fn(),
  updatePasskeyCredential: vi.fn(),
}));

describe("passkey ceremonies", () => {
  const cookieStore = {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
  });

  it("stores only a hash of the short-lived ceremony token", async () => {
    await createCeremony({
      challenge: "challenge-value",
      ceremony: "registration",
      pendingUserId: "00000000-0000-4000-8000-000000000001",
      pendingName: "Maya Chen",
      returnTo: "/dashboard",
      pendingAuthGeneration: null,
    });

    const cookieToken = cookieStore.set.mock.calls[0][1];
    expect(cookieToken).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(storeWebAuthnChallenge).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        challenge: "challenge-value",
        ceremony: "registration",
      }),
    );
    expect(vi.mocked(storeWebAuthnChallenge).mock.calls[0][0].tokenHash).not.toBe(cookieToken);
    expect(cookieStore.set).toHaveBeenCalledWith(
      "isjobs_webauthn",
      cookieToken,
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        path: "/api/auth/passkey",
        maxAge: 300,
      }),
    );
  });

  it("consumes a matching ceremony once and clears its cookie", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "stored-hash",
      challenge: "challenge-value",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
      returnTo: "/jobs/example",
      pendingAuthGeneration: null,
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });

    await expect(consumeCeremony("authentication")).resolves.toMatchObject({
      challenge: "challenge-value",
      returnTo: "/jobs/example",
    });
    expect(consumeWebAuthnChallenge).toHaveBeenCalledWith(
      expect.stringMatching(/^[a-f0-9]{64}$/),
      "authentication",
    );
    expect(cookieStore.delete).toHaveBeenCalledWith("isjobs_webauthn");
  });

  it("rejects missing or expired ceremonies with a safe retry message", async () => {
    cookieStore.get.mockReturnValue(undefined);

    await expect(consumeCeremony("authentication")).rejects.toEqual(
      new PasskeyAuthError("This passkey request expired. Please try again.", 400),
    );
    expect(consumeWebAuthnChallenge).not.toHaveBeenCalled();
  });
});

describe("passkey registration", () => {
  const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
  const pendingUserId = "00000000-0000-4000-8000-000000000001";
  const user = {
    id: pendingUserId,
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-13T12:00:00.000Z",
    updatedAt: "2026-07-13T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
    vi.mocked(generateRegistrationOptions).mockResolvedValue({
      challenge: "registration-challenge",
    } as never);
    vi.mocked(listPasskeyCredentialDescriptorsForUser).mockResolvedValue([]);
    vi.mocked(insertPasskeyCredentialForUser).mockResolvedValue({
      status: "added",
      authGeneration: 5,
    });
    vi.mocked(issueSession).mockResolvedValue(true);
  });

  it("requests one discoverable, verified credential for an opaque user handle", async () => {
    await beginPasskeyRegistration(
      { name: "Maya Chen", returnTo: "/dashboard" },
      "203.0.113.10",
    );

    expect(generateRegistrationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        rpID: "localhost",
        userID: expect.any(Uint8Array),
        userName: "Maya Chen",
        userDisplayName: "Maya Chen",
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
      }),
    );
    expect(storeWebAuthnChallenge).toHaveBeenCalledWith(
      expect.objectContaining({
        challenge: "registration-challenge",
        ceremony: "registration",
        pendingUserId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        pendingName: "Maya Chen",
      }),
    );
  });

  it("binds an added passkey ceremony to the authenticated account", async () => {
    vi.mocked(listPasskeyCredentialDescriptorsForUser).mockResolvedValue([
      { id: "existing-credential", transports: ["internal"] },
    ]);
    await beginPasskeyAddition(user, "Work laptop", 4, "203.0.113.10");

    expect(generateRegistrationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        userID: expect.any(Uint8Array),
        userName: "Maya Chen",
        excludeCredentials: [{ id: "existing-credential", transports: ["internal"] }],
      }),
    );
    const generatedUserId = vi.mocked(generateRegistrationOptions).mock.calls[0][0].userID;
    expect(generatedUserId).toBeDefined();
    expect(Buffer.from(generatedUserId!)).toEqual(
      Buffer.from(pendingUserId.replaceAll("-", ""), "hex"),
    );
    expect(storeWebAuthnChallenge).toHaveBeenCalledWith(
      expect.objectContaining({
        pendingUserId,
        pendingName: "Work laptop",
        pendingAuthGeneration: 4,
        returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
      }),
    );
  });

  it("rejects an invalid passkey name before generating options", async () => {
    await expect(beginPasskeyAddition(user, " ", 4, "203.0.113.10")).rejects.toEqual(
      new PasskeyAuthError("Unable to add a passkey to this account", 400),
    );
    expect(listPasskeyCredentialDescriptorsForUser).not.toHaveBeenCalled();
    expect(generateRegistrationOptions).not.toHaveBeenCalled();
  });

  it("enforces the per-account passkey cap before creating a ceremony", async () => {
    vi.mocked(listPasskeyCredentialDescriptorsForUser).mockResolvedValue(
      Array.from({ length: 10 }, (_, index) => ({
        id: `credential-${index}`,
        transports: ["internal"],
      })),
    );

    await expect(
      beginPasskeyAddition(user, "Work laptop", 4, "203.0.113.10"),
    ).rejects.toEqual(
      new PasskeyAuthError(
        "This account already has 10 passkeys. Revoke one before adding another.",
        409,
      ),
    );
    expect(generateRegistrationOptions).not.toHaveBeenCalled();
    expect(storeWebAuthnChallenge).not.toHaveBeenCalled();
  });

  it("creates the account only after verified registration", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Maya Chen",
      pendingAuthGeneration: null,
      returnTo: "/jobs/example",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(verifyRegistrationResponse).mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: {
          id: "credential-id",
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
        },
        credentialDeviceType: "multiDevice",
        credentialBackedUp: true,
      },
    } as never);
    vi.mocked(createPasskeyUser).mockResolvedValue(user);

    await expect(
      finishPasskeyRegistration({
        id: "credential-id",
        rawId: "credential-id",
        response: {
          clientDataJSON: "client-data",
          attestationObject: "attestation",
          transports: ["internal"],
        },
        type: "public-key",
        clientExtensionResults: {},
      }),
    ).resolves.toEqual({ redirectTo: "/jobs/example", user });

    expect(verifyRegistrationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedChallenge: "registration-challenge",
        expectedOrigin: "http://localhost:3000",
        expectedRPID: "localhost",
        requireUserVerification: true,
      }),
    );
    expect(createPasskeyUser).toHaveBeenCalledWith({
      id: pendingUserId,
      name: "Maya Chen",
      credential: {
        id: "credential-id",
        name: "Passkey",
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    });
    expect(issueSession).toHaveBeenCalledWith(pendingUserId);
  });

  it("does not create an account after invalid registration", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Work laptop",
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(verifyRegistrationResponse).mockResolvedValue({ verified: false } as never);

    await expect(finishPasskeyRegistration({} as never)).rejects.toThrow(
      "Unable to create an account with that passkey",
    );
    expect(createPasskeyUser).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("adds a verified passkey to the authenticated user without creating another account", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Work laptop",
      pendingAuthGeneration: 4,
      returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(verifyRegistrationResponse).mockResolvedValue({
      verified: true,
      registrationInfo: {
        credential: {
          id: "credential-id",
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
        },
        credentialDeviceType: "multiDevice",
        credentialBackedUp: true,
      },
    } as never);

    await expect(
      finishPasskeyAddition(
        {
          id: "credential-id",
          rawId: "credential-id",
          response: {
            clientDataJSON: "client-data",
            attestationObject: "attestation",
            transports: ["internal"],
          },
          type: "public-key",
          clientExtensionResults: {},
        },
        user,
        "Work laptop",
      ),
    ).resolves.toEqual({
      redirectTo: "/dashboard/settings?added=passkey#sign-in-methods",
    });

    expect(insertPasskeyCredentialForUser).toHaveBeenCalledWith({
      userId: pendingUserId,
      credential: expect.objectContaining({ id: "credential-id", name: "Work laptop" }),
      expectedAuthGeneration: 4,
      maximumPasskeys: 10,
    });
    expect(createPasskeyUser).not.toHaveBeenCalled();
    expect(issueSession).toHaveBeenCalledWith(pendingUserId, 5);
  });

  it("rejects an added-passkey ceremony if the signed-in account changes", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Work laptop",
      pendingAuthGeneration: 4,
      returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });

    await expect(
      finishPasskeyAddition(
        {} as never,
        { ...user, id: "00000000-0000-4000-8000-000000000002" },
        "Work laptop",
      ),
    ).rejects.toEqual(
      new PasskeyAuthError("Unable to add a passkey to this account", 400),
    );
    expect(verifyRegistrationResponse).not.toHaveBeenCalled();
    expect(insertPasskeyCredentialForUser).not.toHaveBeenCalled();
  });
});

describe("passkey revocation", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-13T12:00:00.000Z",
    updatedAt: "2026-07-13T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(issueSession).mockResolvedValue(true);
  });

  it("revokes only through the owner-scoped query", async () => {
    vi.mocked(revokePasskeyCredentialForUser).mockResolvedValue({
      status: "revoked",
      authGeneration: 5,
    });

    await expect(revokePasskey(user, "credential-id", 4)).resolves.toBeUndefined();
    expect(revokePasskeyCredentialForUser).toHaveBeenCalledWith({
      userId: user.id,
      credentialId: "credential-id",
      expectedAuthGeneration: 4,
    });
    expect(issueSession).toHaveBeenCalledWith(user.id, 5);
  });

  it("uses the same safe error for missing and other-user credentials", async () => {
    vi.mocked(revokePasskeyCredentialForUser).mockResolvedValue({ status: "not-found" });

    await expect(revokePasskey(user, "other-user-credential", 4)).rejects.toEqual(
      new PasskeyAuthError("Unable to revoke that passkey", 404),
    );
  });

  it("explains how to preserve a sign-in method before last-passkey revocation", async () => {
    vi.mocked(revokePasskeyCredentialForUser).mockResolvedValue({
      status: "last-sign-in-method",
    });

    await expect(revokePasskey(user, "credential-id", 4)).rejects.toEqual(
      new PasskeyAuthError(
        "Add another passkey or a password before revoking your last sign-in method",
        409,
      ),
    );
  });

  it("fails closed if the account changes before revocation or fresh session issuance", async () => {
    vi.mocked(revokePasskeyCredentialForUser).mockResolvedValueOnce({
      status: "account-changed",
    });

    await expect(revokePasskey(user, "credential-id", 4)).rejects.toEqual(
      new PasskeyAuthError("Unable to revoke that passkey", 409),
    );
    expect(issueSession).not.toHaveBeenCalled();

    vi.mocked(revokePasskeyCredentialForUser).mockResolvedValueOnce({
      status: "revoked",
      authGeneration: 5,
    });
    vi.mocked(issueSession).mockResolvedValueOnce(false);

    await expect(revokePasskey(user, "credential-id", 4)).rejects.toEqual(
      new PasskeyAuthError("Unable to revoke that passkey", 409),
    );
  });
});

describe("passkey management authentication", () => {
  const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
  const userId = "00000000-0000-4000-8000-000000000001";
  const user = {
    id: userId,
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-13T12:00:00.000Z",
    updatedAt: "2026-07-13T12:00:00.000Z",
  };

  function managementResponse(userHandleValue?: string) {
    return {
      id: "credential-id",
      rawId: "credential-id",
      response: {
        clientDataJSON: "client-data",
        authenticatorData: "authenticator-data",
        signature: "signature",
        ...(userHandleValue === undefined ? {} : { userHandle: userHandleValue }),
      },
      type: "public-key" as const,
      clientExtensionResults: {},
    };
  }

  function arrangeVerifiedManagementAuthentication(): void {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "management-challenge",
      ceremony: "authentication",
      pendingUserId: userId,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard/settings#sign-in-methods",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue({
      id: "credential-id",
      userId,
      name: "Work laptop",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: false,
      authGeneration: 4,
      lastUsedAt: null,
      createdAt: "2026-07-13T12:00:00.000Z",
      updatedAt: "2026-07-13T12:00:00.000Z",
      user,
    });
    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1, credentialBackedUp: true },
    } as never);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
    vi.mocked(listPasskeyCredentialDescriptorsForUser).mockResolvedValue([
      { id: "credential-id", transports: ["internal"] },
    ]);
    vi.mocked(generateAuthenticationOptions).mockResolvedValue({
      challenge: "management-challenge",
    } as never);
    vi.mocked(updatePasskeyCredential).mockResolvedValue(true);
    vi.mocked(findPasswordCredentialForUser).mockResolvedValue(undefined);
  });

  it("creates a user-scoped, user-verified assertion with isolated rate limits", async () => {
    await beginPasskeyManagementAuthentication(user, "203.0.113.10");

    expect(consumeAuthRateLimit).toHaveBeenCalledTimes(2);
    expect(consumeAuthRateLimit).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ key: expect.stringMatching(/^auth:management:address:/) }),
    );
    expect(consumeAuthRateLimit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ key: expect.stringMatching(/^auth:management:account:/) }),
    );
    expect(generateAuthenticationOptions).toHaveBeenCalledWith({
      rpID: "localhost",
      allowCredentials: [{ id: "credential-id", transports: ["internal"] }],
      userVerification: "required",
    });
    expect(storeWebAuthnChallenge).toHaveBeenCalledWith(
      expect.objectContaining({
        ceremony: "authentication",
        pendingUserId: userId,
        pendingName: null,
        pendingAuthGeneration: null,
      }),
    );
  });

  it("accepts an omitted user handle, advances the counter, and preserves the proof generation", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "management-challenge",
      ceremony: "authentication",
      pendingUserId: userId,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard/settings#sign-in-methods",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue({
      id: "credential-id",
      userId,
      name: "Work laptop",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: false,
      authGeneration: 4,
      lastUsedAt: null,
      createdAt: "2026-07-13T12:00:00.000Z",
      updatedAt: "2026-07-13T12:00:00.000Z",
      user,
    });
    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1, credentialBackedUp: true },
    } as never);

    await expect(
      finishPasskeyManagementAuthentication(
        {
          id: "credential-id",
          rawId: "credential-id",
          response: {
            clientDataJSON: "client-data",
            authenticatorData: "authenticator-data",
            signature: "signature",
          },
          type: "public-key",
          clientExtensionResults: {},
        },
        user,
      ),
    ).resolves.toBe(4);

    expect(updatePasskeyCredential).toHaveBeenCalledWith({
      credentialId: "credential-id",
      userId,
      expectedCounter: 0,
      counter: 1,
      backedUp: true,
    });
    expect(deleteAuthRateLimit).toHaveBeenCalledWith(
      expect.stringMatching(/^auth:management:account:/),
    );
    expect(findPasswordCredentialForUser).toHaveBeenCalledWith(userId);
    expect(vi.mocked(updatePasskeyCredential).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(findPasswordCredentialForUser).mock.invocationCallOrder[0],
    );
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("rejects an incorrect user handle when the authenticator supplies one", async () => {
    arrangeVerifiedManagementAuthentication();
    const otherUserHandle = Buffer.from(
      "00000000-0000-4000-8000-000000000002".replaceAll("-", ""),
      "hex",
    ).toString("base64url");

    await expect(
      finishPasskeyManagementAuthentication(managementResponse(otherUserHandle), user),
    ).rejects.toEqual(new PasskeyAuthError("Unable to verify a sign-in method", 400));

    expect(verifyAuthenticationResponse).not.toHaveBeenCalled();
    expect(updatePasskeyCredential).not.toHaveBeenCalled();
    expect(findPasswordCredentialForUser).not.toHaveBeenCalled();
  });

  it("rejects a password factor observed after WebAuthn verification so account races fail closed", async () => {
    arrangeVerifiedManagementAuthentication();
    vi.mocked(findPasswordCredentialForUser).mockResolvedValue({
      userId,
      authGeneration: 5,
      username: "maya.chen",
      passwordHash: "stored-password-hash",
      createdAt: "2026-07-13T12:00:00.000Z",
      updatedAt: "2026-07-13T12:00:00.000Z",
      user,
    });

    await expect(
      finishPasskeyManagementAuthentication(managementResponse(), user),
    ).rejects.toEqual(new PasskeyAuthError("Unable to verify a sign-in method", 400));

    expect(verifyAuthenticationResponse).toHaveBeenCalled();
    expect(updatePasskeyCredential).toHaveBeenCalled();
    expect(findPasswordCredentialForUser).toHaveBeenCalledWith(userId);
    expect(vi.mocked(updatePasskeyCredential).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(findPasswordCredentialForUser).mock.invocationCallOrder[0],
    );
    expect(deleteAuthRateLimit).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("does not accept a public sign-in ceremony as management proof", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "authentication-challenge",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });

    await expect(
      finishPasskeyManagementAuthentication({ id: "credential-id" } as never, user),
    ).rejects.toEqual(new PasskeyAuthError("Unable to verify a sign-in method", 400));
    expect(findPasskeyCredential).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });
});

describe("passkey authentication", () => {
  const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };
  const userId = "00000000-0000-4000-8000-000000000001";
  const userHandle = Buffer.from(userId.replaceAll("-", ""), "hex").toString("base64url");
  const user = {
    id: userId,
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-13T12:00:00.000Z",
    updatedAt: "2026-07-13T12:00:00.000Z",
  };
  const authenticationResponse = {
    id: "credential-id",
    rawId: "credential-id",
    response: {
      clientDataJSON: "client-data",
      authenticatorData: "authenticator-data",
      signature: "signature",
      userHandle,
    },
    type: "public-key" as const,
    clientExtensionResults: {},
  };

  function arrangeValidAuthentication(): void {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "authentication-challenge",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue({
      id: "credential-id",
      userId,
      name: "Work laptop",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: false,
      authGeneration: 4,
      lastUsedAt: null,
      createdAt: "2026-07-13T12:00:00.000Z",
      updatedAt: "2026-07-13T12:00:00.000Z",
      user,
    });
    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1, credentialBackedUp: true },
    } as never);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
    vi.mocked(generateAuthenticationOptions).mockResolvedValue({
      challenge: "authentication-challenge",
    } as never);
    vi.mocked(updatePasskeyCredential).mockResolvedValue(true);
    vi.mocked(issueSession).mockResolvedValue(true);
  });

  it("generates identifier-free discoverable credential options", async () => {
    await beginPasskeyAuthentication("/dashboard", "203.0.113.10");

    expect(generateAuthenticationOptions).toHaveBeenCalledWith({
      rpID: "localhost",
      allowCredentials: [],
      userVerification: "required",
    });
  });

  it("verifies the credential and user handle before issuing a session", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "authentication-challenge",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue({
      id: "credential-id",
      userId,
      name: "Work laptop",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: false,
      authGeneration: 4,
      lastUsedAt: null,
      createdAt: "2026-07-13T12:00:00.000Z",
      updatedAt: "2026-07-13T12:00:00.000Z",
      user,
    });
    vi.mocked(verifyAuthenticationResponse).mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 1, credentialBackedUp: true },
    } as never);

    await expect(
      finishPasskeyAuthentication({
        id: "credential-id",
        rawId: "credential-id",
        response: {
          clientDataJSON: "client-data",
          authenticatorData: "authenticator-data",
          signature: "signature",
          userHandle,
        },
        type: "public-key",
        clientExtensionResults: {},
      }),
    ).resolves.toEqual({ redirectTo: "/dashboard", user });

    expect(verifyAuthenticationResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedChallenge: "authentication-challenge",
        expectedOrigin: "http://localhost:3000",
        expectedRPID: "localhost",
        requireUserVerification: true,
        credential: expect.objectContaining({ id: "credential-id", counter: 0 }),
      }),
    );
    expect(updatePasskeyCredential).toHaveBeenCalledWith({
      credentialId: "credential-id",
      userId,
      expectedCounter: 0,
      counter: 1,
      backedUp: true,
    });
    expect(issueSession).toHaveBeenCalledWith(userId, 4);
  });

  it("uses a generic error for an unknown credential", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "authentication-challenge",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue(undefined);

    await expect(finishPasskeyAuthentication({ id: "missing" } as never)).rejects.toThrow(
      "Unable to sign in with that passkey",
    );
    expect(verifyAuthenticationResponse).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("fails generically when counter or auth-generation races invalidate sign-in", async () => {
    arrangeValidAuthentication();
    vi.mocked(updatePasskeyCredential).mockResolvedValueOnce(false);

    await expect(finishPasskeyAuthentication(authenticationResponse)).rejects.toEqual(
      new PasskeyAuthError("Unable to sign in with that passkey", 400),
    );
    expect(issueSession).not.toHaveBeenCalled();

    arrangeValidAuthentication();
    vi.mocked(issueSession).mockResolvedValueOnce(false);

    await expect(finishPasskeyAuthentication(authenticationResponse)).rejects.toEqual(
      new PasskeyAuthError("Unable to sign in with that passkey", 400),
    );
    expect(issueSession).toHaveBeenCalledWith(userId, 4);
  });
});

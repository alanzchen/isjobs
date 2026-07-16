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
  beginPasskeyRegistration,
  consumeCeremony,
  createCeremony,
  finishPasskeyAuthentication,
  finishPasskeyAddition,
  finishPasskeyRegistration,
  PasskeyAuthError,
} from "@/lib/passkey-auth";
import { issueSession } from "@/lib/auth";
import {
  consumeWebAuthnChallenge,
  consumeAuthRateLimit,
  createPasskeyUser,
  findPasskeyCredential,
  getAccountCredentialSummary,
  insertPasskeyCredentialForUser,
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
  findPasskeyCredential: vi.fn(),
  getAccountCredentialSummary: vi.fn(),
  insertPasskeyCredentialForUser: vi.fn(),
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
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: false,
      passwordUsername: "maya.chen",
    });
    vi.mocked(insertPasskeyCredentialForUser).mockResolvedValue();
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
    await beginPasskeyAddition(user, "203.0.113.10");

    expect(generateRegistrationOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        userID: expect.any(Uint8Array),
        userName: "Maya Chen",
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
        pendingName: "Maya Chen",
        returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
      }),
    );
  });

  it("does not start another passkey ceremony for an account that already has one", async () => {
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: true,
      passwordUsername: null,
    });

    await expect(beginPasskeyAddition(user, "203.0.113.10")).rejects.toEqual(
      new PasskeyAuthError("This account already has a passkey", 409),
    );
    expect(generateRegistrationOptions).not.toHaveBeenCalled();
  });

  it("creates the account only after verified registration", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Maya Chen",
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
      pendingName: "Maya Chen",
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
      pendingName: "Maya Chen",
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
      ),
    ).resolves.toEqual({
      redirectTo: "/dashboard/settings?added=passkey#sign-in-methods",
    });

    expect(insertPasskeyCredentialForUser).toHaveBeenCalledWith({
      userId: pendingUserId,
      credential: expect.objectContaining({ id: "credential-id" }),
    });
    expect(createPasskeyUser).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("rejects an added-passkey ceremony if the signed-in account changes", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "registration-challenge",
      ceremony: "registration",
      pendingUserId,
      pendingName: "Maya Chen",
      returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });

    await expect(
      finishPasskeyAddition(
        {} as never,
        { ...user, id: "00000000-0000-4000-8000-000000000002" },
      ),
    ).rejects.toEqual(
      new PasskeyAuthError("Unable to add a passkey to this account", 400),
    );
    expect(verifyRegistrationResponse).not.toHaveBeenCalled();
    expect(insertPasskeyCredentialForUser).not.toHaveBeenCalled();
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

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
    vi.mocked(generateAuthenticationOptions).mockResolvedValue({
      challenge: "authentication-challenge",
    } as never);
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
      returnTo: "/dashboard",
      expiresAt: "2026-07-13T12:05:00.000Z",
      createdAt: "2026-07-13T12:00:00.000Z",
    });
    vi.mocked(findPasskeyCredential).mockResolvedValue({
      id: "credential-id",
      userId,
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: false,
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
      counter: 1,
      backedUp: true,
    });
    expect(issueSession).toHaveBeenCalledWith(userId);
  });

  it("uses a generic error for an unknown credential", async () => {
    cookieStore.get.mockReturnValue({ value: "ceremony-token" });
    vi.mocked(consumeWebAuthnChallenge).mockResolvedValue({
      tokenHash: "hash",
      challenge: "authentication-challenge",
      ceremony: "authentication",
      pendingUserId: null,
      pendingName: null,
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
});

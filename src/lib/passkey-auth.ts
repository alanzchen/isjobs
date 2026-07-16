import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";

import { issueSession } from "@/lib/auth";
import { authRateLimitKey } from "@/lib/auth-validation";
import {
  consumeAuthRateLimit,
  consumeWebAuthnChallenge,
  createPasskeyUser,
  findPasskeyCredential,
  getAccountCredentialSummary,
  insertPasskeyCredentialForUser,
  storeWebAuthnChallenge,
  updatePasskeyCredential,
} from "@/lib/db/queries";
import type {
  PasskeyCredentialRecord,
  PublicUser,
  WebAuthnCeremony,
  WebAuthnChallengeRecord,
} from "@/lib/db/types";
import { getPasskeyConfig } from "@/lib/passkey-config";

const ceremonyCookieName = "isjobs_webauthn";
const ceremonyMaxAgeSeconds = 5 * 60;
const authRateLimit = 10;
const authRateLimitWindowSeconds = 15 * 60;

export class PasskeyAuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PasskeyAuthError";
  }
}

export async function beginPasskeyRegistration(
  input: { name: string; returnTo: string },
  clientAddress: string,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  await enforceRateLimit("registration", clientAddress);
  const pendingUserId = randomUUID();
  return createRegistrationOptions({
    userId: pendingUserId,
    name: input.name,
    returnTo: input.returnTo,
  });
}

export async function beginPasskeyAddition(
  user: PublicUser,
  clientAddress: string,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  await enforceRateLimit("registration", clientAddress);
  const credentialSummary = await getAccountCredentialSummary(user.id);
  if (credentialSummary.hasPasskey) {
    throw existingPasskeyError();
  }
  return createRegistrationOptions({
    userId: user.id,
    name: user.name,
    returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
  });
}

async function createRegistrationOptions({
  userId,
  name,
  returnTo,
}: {
  userId: string;
  name: string;
  returnTo: string;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const config = getPasskeyConfig();
  const options = await generateRegistrationOptions({
    rpName: config.rpName,
    rpID: config.rpID,
    userID: uuidToBytes(userId),
    userName: name,
    userDisplayName: name,
    attestationType: "none",
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
  await createCeremony({
    challenge: options.challenge,
    ceremony: "registration",
    pendingUserId: userId,
    pendingName: name,
    returnTo,
  });
  return options;
}

export async function finishPasskeyRegistration(
  response: RegistrationResponseJSON,
): Promise<{ redirectTo: string; user: PublicUser }> {
  const ceremony = await consumeCeremony("registration");
  if (!ceremony.pendingUserId || !ceremony.pendingName) {
    throw invalidRegistrationError();
  }

  const credential = await verifiedRegistrationCredential(
    response,
    ceremony,
    invalidRegistrationError,
  );
  let user: PublicUser;
  try {
    user = await createPasskeyUser({
      id: ceremony.pendingUserId,
      name: ceremony.pendingName,
      credential,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw invalidRegistrationError();
    }
    throw error;
  }
  await issueSession(user.id);
  return { redirectTo: ceremony.returnTo, user };
}

export async function finishPasskeyAddition(
  response: RegistrationResponseJSON,
  user: PublicUser,
): Promise<{ redirectTo: string }> {
  const ceremony = await consumeCeremony("registration");
  if (ceremony.pendingUserId !== user.id || !ceremony.pendingName) {
    throw invalidPasskeyAdditionError();
  }
  const credential = await verifiedRegistrationCredential(
    response,
    ceremony,
    invalidPasskeyAdditionError,
  );
  try {
    await insertPasskeyCredentialForUser({ userId: user.id, credential });
  } catch (error) {
    if (isUniqueViolationForConstraint(error, "passkey_credentials_user_id_key")) {
      throw existingPasskeyError();
    }
    if (isUniqueViolation(error)) {
      throw invalidPasskeyAdditionError();
    }
    throw error;
  }
  return { redirectTo: ceremony.returnTo };
}

async function verifiedRegistrationCredential(
  response: RegistrationResponseJSON,
  ceremony: WebAuthnChallengeRecord,
  invalidError: () => PasskeyAuthError,
): Promise<Omit<PasskeyCredentialRecord, "userId" | "createdAt" | "updatedAt">> {
  const config = getPasskeyConfig();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: ceremony.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
  } catch {
    throw invalidError();
  }
  if (!verification.verified || !verification.registrationInfo) {
    throw invalidError();
  }

  const info = verification.registrationInfo;
  return {
    id: info.credential.id,
    publicKey: info.credential.publicKey,
    counter: info.credential.counter,
    transports: response.response.transports ?? [],
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
  };
}

export async function beginPasskeyAuthentication(
  returnTo: string,
  clientAddress: string,
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  await enforceRateLimit("authentication", clientAddress);
  const config = getPasskeyConfig();
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    allowCredentials: [],
    userVerification: "required",
  });
  await createCeremony({
    challenge: options.challenge,
    ceremony: "authentication",
    pendingUserId: null,
    pendingName: null,
    returnTo,
  });
  return options;
}

export async function finishPasskeyAuthentication(
  response: AuthenticationResponseJSON,
): Promise<{ redirectTo: string; user: PublicUser }> {
  const ceremony = await consumeCeremony("authentication");
  const credential = await findPasskeyCredential(response.id);
  if (!credential || !userHandleMatches(response.response.userHandle, credential.userId)) {
    throw invalidAuthenticationError();
  }

  const config = getPasskeyConfig();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: ceremony.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
      credential: {
        id: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        transports: credential.transports,
      },
    });
  } catch {
    throw invalidAuthenticationError();
  }
  if (!verification.verified) {
    throw invalidAuthenticationError();
  }

  await updatePasskeyCredential({
    credentialId: credential.id,
    counter: verification.authenticationInfo.newCounter,
    backedUp: verification.authenticationInfo.credentialBackedUp,
  });
  await issueSession(credential.userId);
  return { redirectTo: ceremony.returnTo, user: credential.user };
}

export async function createCeremony({
  challenge,
  ceremony,
  pendingUserId,
  pendingName,
  returnTo,
}: {
  challenge: string;
  ceremony: WebAuthnCeremony;
  pendingUserId: string | null;
  pendingName: string | null;
  returnTo: string;
}): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ceremonyMaxAgeSeconds * 1000);
  await storeWebAuthnChallenge({
    tokenHash: hashToken(token),
    challenge,
    ceremony,
    pendingUserId,
    pendingName,
    returnTo,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(ceremonyCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/passkey",
    maxAge: ceremonyMaxAgeSeconds,
  });
}

export async function consumeCeremony(
  ceremony: WebAuthnCeremony,
): Promise<WebAuthnChallengeRecord> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ceremonyCookieName)?.value;
  if (!token) {
    throw expiredCeremonyError();
  }

  cookieStore.delete(ceremonyCookieName);
  const challenge = await consumeWebAuthnChallenge(hashToken(token), ceremony);
  if (!challenge) {
    throw expiredCeremonyError();
  }
  return challenge;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function expiredCeremonyError(): PasskeyAuthError {
  return new PasskeyAuthError("This passkey request expired. Please try again.", 400);
}

async function enforceRateLimit(
  ceremony: WebAuthnCeremony,
  clientAddress: string,
): Promise<void> {
  const allowed = await consumeAuthRateLimit({
    key: authRateLimitKey(ceremony, clientAddress),
    limit: authRateLimit,
    windowSeconds: authRateLimitWindowSeconds,
  });
  if (!allowed) {
    throw new PasskeyAuthError("Too many attempts. Please wait 15 minutes and try again.", 429);
  }
}

function uuidToBytes(id: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(16);
  bytes.set(Buffer.from(id.replaceAll("-", ""), "hex"));
  return bytes;
}

function userHandleMatches(userHandle: string | undefined, userId: string): boolean {
  if (!userHandle) {
    return false;
  }
  try {
    const actual = Buffer.from(userHandle, "base64url");
    const expected = Buffer.from(uuidToBytes(userId));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function invalidRegistrationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to create an account with that passkey", 400);
}

function invalidPasskeyAdditionError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to add a passkey to this account", 400);
}

function existingPasskeyError(): PasskeyAuthError {
  return new PasskeyAuthError("This account already has a passkey", 409);
}

function invalidAuthenticationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to sign in with that passkey", 400);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function isUniqueViolationForConstraint(error: unknown, constraintName: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505" &&
    "constraint_name" in error &&
    error.constraint_name === constraintName
  );
}

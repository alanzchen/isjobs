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
import {
  authManagementAccountRateLimitKey,
  authManagementAddressRateLimitKey,
  authRateLimitKey,
  passkeyNameSchema,
} from "@/lib/auth-validation";
import {
  consumeAuthRateLimit,
  consumeWebAuthnChallenge,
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
import type {
  NewPasskeyCredential,
  PublicUser,
  WebAuthnCeremony,
  WebAuthnChallengeRecord,
} from "@/lib/db/types";
import { getPasskeyConfig } from "@/lib/passkey-config";

const ceremonyCookieName = "isjobs_webauthn";
const ceremonyMaxAgeSeconds = 5 * 60;
const authRateLimit = 10;
const authRateLimitWindowSeconds = 15 * 60;
const defaultPasskeyName = "Passkey";
const maximumPasskeysPerAccount = 10;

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
    userName: input.name,
    pendingName: input.name,
    returnTo: input.returnTo,
    excludeCredentials: [],
    pendingAuthGeneration: null,
  });
}

export async function beginPasskeyAddition(
  user: PublicUser,
  name: string,
  expectedAuthGeneration: number,
  clientAddress: string,
): Promise<PublicKeyCredentialCreationOptionsJSON> {
  await enforceRateLimit("registration", clientAddress);
  const parsedName = passkeyNameSchema.safeParse(name);
  if (
    !parsedName.success ||
    !Number.isSafeInteger(expectedAuthGeneration) ||
    expectedAuthGeneration < 0
  ) {
    throw invalidPasskeyAdditionError();
  }
  const existingCredentials = await listPasskeyCredentialDescriptorsForUser(user.id);
  if (existingCredentials.length >= maximumPasskeysPerAccount) {
    throw passkeyLimitError();
  }
  return createRegistrationOptions({
    userId: user.id,
    userName: user.name,
    pendingName: parsedName.data,
    returnTo: "/dashboard/settings?added=passkey#sign-in-methods",
    excludeCredentials: existingCredentials,
    pendingAuthGeneration: expectedAuthGeneration,
  });
}

async function createRegistrationOptions({
  userId,
  userName,
  pendingName,
  returnTo,
  excludeCredentials,
  pendingAuthGeneration,
}: {
  userId: string;
  userName: string;
  pendingName: string;
  returnTo: string;
  excludeCredentials: Array<{ id: string; transports: NewPasskeyCredential["transports"] }>;
  pendingAuthGeneration: number | null;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const config = getPasskeyConfig();
  const options = await generateRegistrationOptions({
    rpName: config.rpName,
    rpID: config.rpID,
    userID: uuidToBytes(userId),
    userName,
    userDisplayName: userName,
    attestationType: "none",
    excludeCredentials,
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
  await createCeremony({
    challenge: options.challenge,
    ceremony: "registration",
    pendingUserId: userId,
    pendingName,
    returnTo,
    pendingAuthGeneration,
  });
  return options;
}

export async function finishPasskeyRegistration(
  response: RegistrationResponseJSON,
): Promise<{ redirectTo: string; user: PublicUser }> {
  const ceremony = await consumeCeremony("registration");
  if (
    !ceremony.pendingUserId ||
    !ceremony.pendingName ||
    ceremony.pendingAuthGeneration !== null
  ) {
    throw invalidRegistrationError();
  }

  const credential = await verifiedRegistrationCredential(
    response,
    ceremony,
    defaultPasskeyName,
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
  const issued = await issueSession(user.id);
  if (!issued) {
    throw invalidRegistrationError();
  }
  return { redirectTo: ceremony.returnTo, user };
}

export async function finishPasskeyAddition(
  response: RegistrationResponseJSON,
  user: PublicUser,
  name: string,
): Promise<{ redirectTo: string }> {
  const ceremony = await consumeCeremony("registration");
  const parsedName = passkeyNameSchema.safeParse(name);
  if (
    !parsedName.success ||
    ceremony.pendingUserId !== user.id ||
    ceremony.pendingName !== parsedName.data ||
    ceremony.pendingAuthGeneration === null
  ) {
    throw invalidPasskeyAdditionError();
  }
  const credential = await verifiedRegistrationCredential(
    response,
    ceremony,
    parsedName.data,
    invalidPasskeyAdditionError,
  );
  let result: Awaited<ReturnType<typeof insertPasskeyCredentialForUser>>;
  try {
    result = await insertPasskeyCredentialForUser({
      userId: user.id,
      credential,
      expectedAuthGeneration: ceremony.pendingAuthGeneration,
      maximumPasskeys: maximumPasskeysPerAccount,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw invalidPasskeyAdditionError();
    }
    throw error;
  }
  if (result.status === "limit-reached") {
    throw passkeyLimitError();
  }
  if (result.status === "account-changed") {
    throw invalidPasskeyAdditionError();
  }
  const issued = await issueSession(user.id, result.authGeneration);
  if (!issued) {
    throw invalidPasskeyAdditionError();
  }
  return { redirectTo: ceremony.returnTo };
}

async function verifiedRegistrationCredential(
  response: RegistrationResponseJSON,
  ceremony: WebAuthnChallengeRecord,
  name: string,
  invalidError: () => PasskeyAuthError,
): Promise<NewPasskeyCredential> {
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
    name,
    publicKey: info.credential.publicKey,
    counter: info.credential.counter,
    transports: response.response.transports ?? [],
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
  };
}

export async function revokePasskey(
  user: PublicUser,
  credentialId: string,
  expectedAuthGeneration: number,
): Promise<void> {
  if (
    !credentialId ||
    credentialId.length > 2048 ||
    !Number.isSafeInteger(expectedAuthGeneration) ||
    expectedAuthGeneration < 0
  ) {
    throw invalidPasskeyRevocationError();
  }
  const result = await revokePasskeyCredentialForUser({
    userId: user.id,
    credentialId,
    expectedAuthGeneration,
  });
  if (result.status === "revoked") {
    const issued = await issueSession(user.id, result.authGeneration);
    if (!issued) {
      throw accountChangedRevocationError();
    }
    return;
  }
  if (result.status === "last-sign-in-method") {
    throw new PasskeyAuthError(
      "Add another passkey or a password before revoking your last sign-in method",
      409,
    );
  }
  if (result.status === "account-changed") {
    throw accountChangedRevocationError();
  }
  throw invalidPasskeyRevocationError();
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
    pendingAuthGeneration: null,
  });
  return options;
}

export async function beginPasskeyManagementAuthentication(
  user: PublicUser,
  clientAddress: string,
): Promise<PublicKeyCredentialRequestOptionsJSON> {
  await enforceManagementRateLimit(user.id, clientAddress);
  const credentials = await listPasskeyCredentialDescriptorsForUser(user.id);
  if (credentials.length === 0) {
    throw invalidManagementAuthenticationError();
  }

  const config = getPasskeyConfig();
  const options = await generateAuthenticationOptions({
    rpID: config.rpID,
    allowCredentials: credentials,
    userVerification: "required",
  });
  await createCeremony({
    challenge: options.challenge,
    ceremony: "authentication",
    pendingUserId: user.id,
    pendingName: null,
    returnTo: "/dashboard/settings#sign-in-methods",
    pendingAuthGeneration: null,
  });
  return options;
}

export async function finishPasskeyManagementAuthentication(
  response: AuthenticationResponseJSON,
  user: PublicUser,
): Promise<number> {
  const ceremony = await consumeCeremony("authentication");
  if (
    ceremony.pendingUserId !== user.id ||
    ceremony.pendingName !== null ||
    ceremony.pendingAuthGeneration !== null
  ) {
    throw invalidManagementAuthenticationError();
  }

  const credential = await findPasskeyCredential(response.id);
  if (
    !credential ||
    credential.userId !== user.id ||
    (response.response.userHandle !== undefined &&
      !userHandleMatches(response.response.userHandle, user.id))
  ) {
    throw invalidManagementAuthenticationError();
  }

  await verifyAndUpdateAuthentication(
    response,
    ceremony,
    credential,
    invalidManagementAuthenticationError,
  );
  if (await findPasswordCredentialForUser(user.id)) {
    throw invalidManagementAuthenticationError();
  }
  await deleteAuthRateLimit(authManagementAccountRateLimitKey(user.id));
  return credential.authGeneration;
}

export async function finishPasskeyAuthentication(
  response: AuthenticationResponseJSON,
): Promise<{ redirectTo: string; user: PublicUser }> {
  const ceremony = await consumeCeremony("authentication");
  if (
    ceremony.pendingUserId !== null ||
    ceremony.pendingName !== null ||
    ceremony.pendingAuthGeneration !== null
  ) {
    throw invalidAuthenticationError();
  }
  const credential = await findPasskeyCredential(response.id);
  if (!credential || !userHandleMatches(response.response.userHandle, credential.userId)) {
    throw invalidAuthenticationError();
  }

  await verifyAndUpdateAuthentication(
    response,
    ceremony,
    credential,
    invalidAuthenticationError,
  );
  const issued = await issueSession(credential.userId, credential.authGeneration);
  if (!issued) {
    throw invalidAuthenticationError();
  }
  return { redirectTo: ceremony.returnTo, user: credential.user };
}

async function verifyAndUpdateAuthentication(
  response: AuthenticationResponseJSON,
  ceremony: WebAuthnChallengeRecord,
  credential: NonNullable<Awaited<ReturnType<typeof findPasskeyCredential>>>,
  invalidError: () => PasskeyAuthError,
): Promise<void> {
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
    throw invalidError();
  }
  if (!verification.verified) {
    throw invalidError();
  }

  const updated = await updatePasskeyCredential({
    credentialId: credential.id,
    userId: credential.userId,
    expectedCounter: credential.counter,
    counter: verification.authenticationInfo.newCounter,
    backedUp: verification.authenticationInfo.credentialBackedUp,
  });
  if (!updated) {
    throw invalidError();
  }
}

export async function createCeremony({
  challenge,
  ceremony,
  pendingUserId,
  pendingName,
  returnTo,
  pendingAuthGeneration,
}: {
  challenge: string;
  ceremony: WebAuthnCeremony;
  pendingUserId: string | null;
  pendingName: string | null;
  returnTo: string;
  pendingAuthGeneration: number | null;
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
    pendingAuthGeneration,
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

async function enforceManagementRateLimit(
  userId: string,
  clientAddress: string,
): Promise<void> {
  for (const key of [
    authManagementAddressRateLimitKey(clientAddress),
    authManagementAccountRateLimitKey(userId),
  ]) {
    const allowed = await consumeAuthRateLimit({
      key,
      limit: authRateLimit,
      windowSeconds: authRateLimitWindowSeconds,
    });
    if (!allowed) {
      throw new PasskeyAuthError("Too many attempts. Please wait 15 minutes and try again.", 429);
    }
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

function invalidAuthenticationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to sign in with that passkey", 400);
}

function invalidManagementAuthenticationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to verify a sign-in method", 400);
}

function passkeyLimitError(): PasskeyAuthError {
  return new PasskeyAuthError(
    `This account already has ${maximumPasskeysPerAccount} passkeys. Revoke one before adding another.`,
    409,
  );
}

function invalidPasskeyRevocationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to revoke that passkey", 404);
}

function accountChangedRevocationError(): PasskeyAuthError {
  return new PasskeyAuthError("Unable to revoke that passkey", 409);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

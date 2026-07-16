import { issueSession } from "@/lib/auth";
import {
  authManagementAccountRateLimitKey,
  authManagementAddressRateLimitKey,
  passwordAccountRateLimitKey,
  passwordAddressRateLimitKey,
  passwordResetAccountRateLimitKey,
} from "@/lib/auth-validation";
import {
  consumeAuthRateLimit,
  createPasswordUser,
  deleteAuthRateLimit,
  findPasswordCredentialByUsername,
  findPasswordCredentialForUser,
  insertPasswordCredentialForUser,
  replacePasswordCredentialForUser,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { hashPassword, verifyPassword } from "@/lib/password-crypto";

const accountRateLimit = 10;
const registrationAddressRateLimit = 10;
const authenticationAddressRateLimit = 100;
const authRateLimitWindowSeconds = 15 * 60;
const dummyPasswordHash =
  "scrypt:v1:32768:8:3:AAAAAAAAAAAAAAAAAAAAAA:TZ_3OPrqZ_FE-u0ccrZ3GtezTteV64oS3aZhJ_EVW5A";

export type PasswordAuthErrorCode =
  | "account-changed"
  | "credential-missing"
  | "credential-exists"
  | "invalid-credentials"
  | "rate-limited"
  | "username-unavailable";

export class PasswordAuthError extends Error {
  constructor(
    readonly code: PasswordAuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PasswordAuthError";
  }
}

export async function registerPasswordAccount(
  input: { name: string; username: string; password: string },
  clientAddress: string,
): Promise<PublicUser> {
  await enforceRateLimit(
    passwordAddressRateLimitKey("registration", clientAddress),
    registrationAddressRateLimit,
  );
  const username = normalizeUsername(input.username);
  const passwordHash = await hashPassword(input.password.normalize("NFC"));

  let user: PublicUser;
  try {
    user = await createPasswordUser({
      name: input.name.trim(),
      username,
      passwordHash,
    });
  } catch (error) {
    if (isUsernameConflict(error)) {
      throw new PasswordAuthError(
        "username-unavailable",
        "Unable to create an account with those details",
      );
    }
    throw error;
  }

  const issued = await issueSession(user.id);
  if (!issued) {
    throw new PasswordAuthError(
      "invalid-credentials",
      "Unable to create an account with those details",
    );
  }
  return user;
}

export async function addPasswordCredentialToAccount(
  userId: string,
  input: { username: string; password: string },
  expectedAuthGeneration: number,
  clientAddress: string,
): Promise<void> {
  if (!Number.isSafeInteger(expectedAuthGeneration) || expectedAuthGeneration < 0) {
    throw accountChangedCredentialAdditionError();
  }
  await enforceRateLimit(
    passwordAddressRateLimitKey("registration", clientAddress),
    registrationAddressRateLimit,
  );
  const username = normalizeUsername(input.username);
  const passwordHash = await hashPassword(input.password.normalize("NFC"));

  try {
    const authGeneration = await insertPasswordCredentialForUser({
      userId,
      expectedAuthGeneration,
      username,
      passwordHash,
    });
    if (authGeneration === null) {
      throw accountChangedCredentialAdditionError();
    }
    const issued = await issueSession(userId, authGeneration);
    if (!issued) {
      throw accountChangedCredentialAdditionError();
    }
  } catch (error) {
    if (error instanceof PasswordAuthError) {
      throw error;
    }
    if (isConstraintConflict(error, "password_credentials_pkey")) {
      throw new PasswordAuthError(
        "credential-exists",
        "This account already has a username and password",
      );
    }
    if (isUsernameConflict(error)) {
      throw new PasswordAuthError(
        "username-unavailable",
        "Unable to add a username and password with those details",
      );
    }
    throw error;
  }
}

export async function authenticatePasswordAccount(
  usernameInput: string,
  passwordInput: string,
  clientAddress: string,
): Promise<PublicUser> {
  await enforceRateLimit(
    passwordAddressRateLimitKey("authentication", clientAddress),
    authenticationAddressRateLimit,
  );
  const username = normalizeUsername(usernameInput);
  const credential = await findPasswordCredentialByUsername(username);
  const accountRateLimitKey = passwordAccountRateLimitKey(credential?.userId ?? "unknown");
  const [accountAllowed, passwordMatches] = await Promise.all([
    consumeRateLimit(accountRateLimitKey, accountRateLimit),
    verifyPassword(
      passwordInput.normalize("NFC"),
      credential?.passwordHash ?? dummyPasswordHash,
    ),
  ]);

  if (!accountAllowed || !credential || !passwordMatches) {
    throw new PasswordAuthError("invalid-credentials", "Invalid username or password");
  }

  await deleteAuthRateLimit(accountRateLimitKey);
  const issued = await issueSession(credential.userId, credential.authGeneration);
  if (!issued) {
    throw new PasswordAuthError("invalid-credentials", "Invalid username or password");
  }
  return credential.user;
}

export async function verifyPasswordCredentialForAccount(
  userId: string,
  currentPassword: string,
  clientAddress: string,
): Promise<number> {
  await enforceRateLimit(authManagementAddressRateLimitKey(clientAddress), accountRateLimit);
  const accountRateLimitKey = authManagementAccountRateLimitKey(userId);
  await enforceRateLimit(accountRateLimitKey, accountRateLimit);

  const credential = await findPasswordCredentialForUser(userId);
  const passwordMatches = await verifyPassword(
    currentPassword.normalize("NFC"),
    credential?.passwordHash ?? dummyPasswordHash,
  );
  if (!credential || !passwordMatches) {
    throw invalidManagementPasswordError();
  }

  await deleteAuthRateLimit(accountRateLimitKey);
  return credential.authGeneration;
}

export async function resetPasswordCredentialForAccount(
  userId: string,
  input: { currentPassword: string; password: string },
  clientAddress: string,
): Promise<void> {
  await enforceRateLimit(
    passwordAddressRateLimitKey("reset", clientAddress),
    registrationAddressRateLimit,
  );
  const accountRateLimitKey = passwordResetAccountRateLimitKey(userId);
  await enforceRateLimit(accountRateLimitKey, accountRateLimit);

  const credential = await findPasswordCredentialForUser(userId);
  if (!credential) {
    throw missingPasswordCredentialError();
  }

  const passwordMatches = await verifyPassword(
    input.currentPassword.normalize("NFC"),
    credential.passwordHash,
  );
  if (!passwordMatches) {
    throw new PasswordAuthError("invalid-credentials", "Current password is incorrect");
  }

  const passwordHash = await hashPassword(input.password.normalize("NFC"));
  const replaced = await replacePasswordCredentialForUser({
    userId,
    currentPasswordHash: credential.passwordHash,
    passwordHash,
    expectedAuthGeneration: credential.authGeneration,
  });
  if (replaced === null) {
    throw missingPasswordCredentialError();
  }

  await deleteAuthRateLimit(accountRateLimitKey);
  const issued = await issueSession(userId, replaced);
  if (!issued) {
    throw missingPasswordCredentialError();
  }
}

async function enforceRateLimit(key: string, limit: number): Promise<void> {
  const allowed = await consumeRateLimit(key, limit);
  if (!allowed) {
    throw new PasswordAuthError(
      "rate-limited",
      "Too many attempts. Please wait 15 minutes and try again.",
    );
  }
}

async function consumeRateLimit(key: string, limit: number): Promise<boolean> {
  return consumeAuthRateLimit({
    key,
    limit,
    windowSeconds: authRateLimitWindowSeconds,
  });
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function missingPasswordCredentialError(): PasswordAuthError {
  return new PasswordAuthError(
    "credential-missing",
    "Unable to reset the password. Refresh and try again.",
  );
}

function accountChangedCredentialAdditionError(): PasswordAuthError {
  return new PasswordAuthError(
    "account-changed",
    "Unable to add a username and password. Refresh and try again.",
  );
}

function invalidManagementPasswordError(): PasswordAuthError {
  return new PasswordAuthError("invalid-credentials", "Unable to verify your password");
}

function isUsernameConflict(error: unknown): boolean {
  return isConstraintConflict(error, "password_credentials_username_unique");
}

function isConstraintConflict(error: unknown, constraintName: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505" &&
    "constraint_name" in error &&
    error.constraint_name === constraintName
  );
}

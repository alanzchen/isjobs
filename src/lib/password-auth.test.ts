import { beforeEach, describe, expect, it, vi } from "vitest";

import { issueSession } from "@/lib/auth";
import {
  consumeAuthRateLimit,
  createPasswordUser,
  deleteAuthRateLimit,
  findPasswordCredentialByUsername,
  insertPasswordCredentialForUser,
} from "@/lib/db/queries";
import {
  addPasswordCredentialToAccount,
  authenticatePasswordAccount,
  PasswordAuthError,
  registerPasswordAccount,
} from "@/lib/password-auth";
import { hashPassword, verifyPassword } from "@/lib/password-crypto";

vi.mock("@/lib/auth", () => ({ issueSession: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  consumeAuthRateLimit: vi.fn(),
  createPasswordUser: vi.fn(),
  deleteAuthRateLimit: vi.fn(),
  findPasswordCredentialByUsername: vi.fn(),
  insertPasswordCredentialForUser: vi.fn(),
}));
vi.mock("@/lib/password-crypto", () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

describe("password authentication", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-15T12:00:00.000Z",
    updatedAt: "2026-07-15T12:00:00.000Z",
  };
  const credential = {
    userId: user.id,
    username: "maya.chen",
    passwordHash: "stored-password-hash",
    createdAt: "2026-07-15T12:00:00.000Z",
    updatedAt: "2026-07-15T12:00:00.000Z",
    user,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(true);
    vi.mocked(hashPassword).mockResolvedValue("stored-password-hash");
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(createPasswordUser).mockResolvedValue(user);
    vi.mocked(findPasswordCredentialByUsername).mockResolvedValue(credential);
    vi.mocked(insertPasswordCredentialForUser).mockResolvedValue();
  });

  it("hashes and atomically persists a normalized password account before issuing a session", async () => {
    await expect(
      registerPasswordAccount(
        {
          name: "  Maya Chen  ",
          username: "  Maya.Chen  ",
          password: "correct horse battery staple",
        },
        "203.0.113.10",
      ),
    ).resolves.toEqual(user);

    expect(hashPassword).toHaveBeenCalledWith("correct horse battery staple");
    expect(createPasswordUser).toHaveBeenCalledWith({
      name: "Maya Chen",
      username: "maya.chen",
      passwordHash: "stored-password-hash",
    });
    expect(issueSession).toHaveBeenCalledWith(user.id);
  });

  it("turns only the named username constraint into an expected account conflict", async () => {
    vi.mocked(createPasswordUser).mockRejectedValue({
      code: "23505",
      constraint_name: "password_credentials_username_unique",
    });

    await expect(
      registerPasswordAccount(
        {
          name: "Maya Chen",
          username: "maya.chen",
          password: "correct horse battery staple",
        },
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError(
        "username-unavailable",
        "Unable to create an account with those details",
      ),
    );
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("adds a password credential to the authenticated user without creating a new account", async () => {
    await expect(
      addPasswordCredentialToAccount(
        user.id,
        {
          username: "  Maya.Chen  ",
          password: "correct horse battery staple",
        },
        "203.0.113.10",
      ),
    ).resolves.toBeUndefined();

    expect(insertPasswordCredentialForUser).toHaveBeenCalledWith({
      userId: user.id,
      username: "maya.chen",
      passwordHash: "stored-password-hash",
    });
    expect(createPasswordUser).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("does not replace an existing password credential", async () => {
    vi.mocked(insertPasswordCredentialForUser).mockRejectedValue({
      code: "23505",
      constraint_name: "password_credentials_pkey",
    });

    await expect(
      addPasswordCredentialToAccount(
        user.id,
        {
          username: "maya.chen",
          password: "correct horse battery staple",
        },
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError(
        "credential-exists",
        "This account already has a username and password",
      ),
    );
  });

  it("checks address and stable account limits, clears the account limit, and issues a session", async () => {
    await expect(
      authenticatePasswordAccount(
        " Maya.Chen ",
        "correct horse battery staple",
        "203.0.113.10",
      ),
    ).resolves.toEqual(user);

    expect(findPasswordCredentialByUsername).toHaveBeenCalledWith("maya.chen");
    expect(consumeAuthRateLimit).toHaveBeenCalledTimes(2);
    expect(consumeAuthRateLimit).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ limit: 100 }),
    );
    expect(consumeAuthRateLimit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ limit: 10 }),
    );
    expect(verifyPassword).toHaveBeenCalledWith(
      "correct horse battery staple",
      "stored-password-hash",
    );
    expect(deleteAuthRateLimit).toHaveBeenCalledWith(
      expect.stringMatching(/^auth:password:account:/),
    );
    expect(issueSession).toHaveBeenCalledWith(user.id);
  });

  it("performs one same-cost dummy verification for an unknown username", async () => {
    vi.mocked(findPasswordCredentialByUsername).mockResolvedValue(undefined);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    await expect(
      authenticatePasswordAccount(
        "missing-user",
        "candidate password value",
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError("invalid-credentials", "Invalid username or password"),
    );

    expect(consumeAuthRateLimit).toHaveBeenCalledTimes(2);
    expect(consumeAuthRateLimit).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ key: expect.stringMatching(/^auth:password:account:/) }),
    );
    expect(verifyPassword).toHaveBeenCalledOnce();
    expect(verifyPassword).toHaveBeenCalledWith(
      "candidate password value",
      expect.stringMatching(/^scrypt:v1:32768:8:3:/),
    );
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("uses the same generic error for a wrong password", async () => {
    vi.mocked(verifyPassword).mockResolvedValue(false);

    await expect(
      authenticatePasswordAccount(
        "maya.chen",
        "incorrect password value",
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError("invalid-credentials", "Invalid username or password"),
    );
    expect(deleteAuthRateLimit).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("keeps an account lockout indistinguishable from invalid credentials", async () => {
    vi.mocked(consumeAuthRateLimit)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(
      authenticatePasswordAccount(
        "maya.chen",
        "correct horse battery staple",
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError("invalid-credentials", "Invalid username or password"),
    );
    expect(verifyPassword).toHaveBeenCalledOnce();
    expect(deleteAuthRateLimit).not.toHaveBeenCalled();
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("stops before lookup and password work when the address is limited", async () => {
    vi.mocked(consumeAuthRateLimit).mockResolvedValue(false);

    await expect(
      authenticatePasswordAccount(
        "maya.chen",
        "correct horse battery staple",
        "203.0.113.10",
      ),
    ).rejects.toEqual(
      new PasswordAuthError(
        "rate-limited",
        "Too many attempts. Please wait 15 minutes and try again.",
      ),
    );
    expect(findPasswordCredentialByUsername).not.toHaveBeenCalled();
    expect(verifyPassword).not.toHaveBeenCalled();
  });
});

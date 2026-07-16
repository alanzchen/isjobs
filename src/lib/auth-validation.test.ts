import { describe, expect, it } from "vitest";

import {
  authenticationRequestSchema,
  authRateLimitKey,
  passwordAccountRateLimitKey,
  passwordAddressRateLimitKey,
  passwordCredentialFormSchema,
  passwordSignInFormSchema,
  passwordSignUpFormSchema,
  registrationRequestSchema,
} from "@/lib/auth-validation";

describe("passkey request validation", () => {
  it("normalizes a registration name and safe return path", () => {
    expect(
      registrationRequestSchema.parse({
        name: "  Maya Chen  ",
        returnTo: "/jobs/example",
      }),
    ).toEqual({ name: "Maya Chen", returnTo: "/jobs/example" });
  });

  it("rejects invalid names and replaces unsafe return paths", () => {
    expect(registrationRequestSchema.safeParse({ name: "M" }).success).toBe(false);
    expect(
      authenticationRequestSchema.parse({ returnTo: "//evil.example" }),
    ).toEqual({ returnTo: "/dashboard" });
  });

  it("builds deterministic non-PII address rate-limit keys", () => {
    const first = authRateLimitKey("registration", "203.0.113.10");
    const second = authRateLimitKey("registration", "203.0.113.10");

    expect(first).toBe(second);
    expect(first).toMatch(/^auth:registration:address:/);
    expect(first).not.toContain("203.0.113.10");
  });
});

describe("username and password validation", () => {
  it("normalizes public account fields and preserves a safe return path", () => {
    expect(
      passwordSignUpFormSchema.parse({
        name: "  Maya Chen  ",
        username: "  Maya.Chen  ",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
        returnTo: "/jobs/example",
      }),
    ).toEqual({
      name: "Maya Chen",
      username: "maya.chen",
      password: "correct horse battery staple",
      confirmPassword: "correct horse battery staple",
      returnTo: "/jobs/example",
    });
  });

  it("rejects invalid usernames, short passwords, and mismatched confirmation", () => {
    const parsed = passwordSignUpFormSchema.safeParse({
      name: "Maya Chen",
      username: "_maya_",
      password: "too short",
      confirmPassword: "something else entirely",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(["username", "password", "confirmPassword"]),
      );
    }
  });

  it("normalizes canonically equivalent Unicode passwords without trimming them", () => {
    const decomposed = `${"e\u0301".repeat(8)} passphrase`;
    const parsed = passwordSignInFormSchema.parse({
      username: "Maya-Chen",
      password: decomposed,
      returnTo: "//evil.example",
    });

    expect(parsed.username).toBe("maya-chen");
    expect(parsed.password).toBe(decomposed.normalize("NFC"));
    expect(parsed.returnTo).toBe("/dashboard");
  });

  it("validates a password credential without requiring a second account name", () => {
    expect(
      passwordCredentialFormSchema.parse({
        username: "  Maya.Chen  ",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
      }),
    ).toEqual({
      username: "maya.chen",
      password: "correct horse battery staple",
      confirmPassword: "correct horse battery staple",
    });
  });

  it("builds deterministic hashed password rate-limit keys", () => {
    const addressKey = passwordAddressRateLimitKey("authentication", "203.0.113.10");
    const accountKey = passwordAccountRateLimitKey("00000000-0000-4000-8000-000000000001");

    expect(addressKey).toMatch(/^auth:password:authentication:address:/);
    expect(accountKey).toMatch(/^auth:password:account:/);
    expect(`${addressKey} ${accountKey}`).not.toContain("203.0.113.10");
    expect(`${addressKey} ${accountKey}`).not.toContain("00000000-0000-4000-8000-000000000001");
  });
});

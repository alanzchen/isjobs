import { describe, expect, it } from "vitest";

import {
  authenticationRequestSchema,
  authenticationResponseSchema,
  authManagementAccountRateLimitKey,
  authManagementAddressRateLimitKey,
  authRateLimitKey,
  passkeyNameSchema,
  passwordAccountRateLimitKey,
  passwordAddressRateLimitKey,
  passwordCredentialFormSchema,
  passwordResetAccountRateLimitKey,
  passwordResetFormSchema,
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

  it("counts passkey-name limits by Unicode code point", () => {
    expect(passkeyNameSchema.parse(`  ${"😀".repeat(80)}  `)).toBe("😀".repeat(80));
    expect(passkeyNameSchema.safeParse("😀".repeat(81)).success).toBe(false);
  });

  it("strictly validates WebAuthn authentication response envelopes", () => {
    const response = {
      id: "credential-id",
      rawId: "credential-id",
      response: {
        clientDataJSON: "client-data",
        authenticatorData: "authenticator-data",
        signature: "signature",
        userHandle: "user-handle",
      },
      type: "public-key",
      clientExtensionResults: {},
    };

    expect(authenticationResponseSchema.safeParse(response).success).toBe(true);
    expect(
      authenticationResponseSchema.safeParse({ ...response, unexpected: true }).success,
    ).toBe(false);
    expect(
      authenticationResponseSchema.safeParse({
        ...response,
        response: { ...response.response, signature: "not base64url!" },
      }).success,
    ).toBe(false);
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

  it("validates and normalizes a current password and replacement password", () => {
    const decomposedCurrentPassword = `${"e\u0301".repeat(8)} old`;
    const decomposedNewPassword = `${"a\u0301".repeat(8)} replacement`;

    expect(
      passwordResetFormSchema.parse({
        currentPassword: decomposedCurrentPassword,
        password: decomposedNewPassword,
        confirmPassword: decomposedNewPassword,
      }),
    ).toEqual({
      currentPassword: decomposedCurrentPassword.normalize("NFC"),
      password: decomposedNewPassword.normalize("NFC"),
      confirmPassword: decomposedNewPassword.normalize("NFC"),
    });
  });

  it("requires a current password and a valid matching replacement without preserving policy assumptions", () => {
    const parsed = passwordResetFormSchema.safeParse({
      currentPassword: "",
      password: "too short",
      confirmPassword: "something else entirely",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(["currentPassword", "password", "confirmPassword"]),
      );
    }

    expect(
      passwordResetFormSchema.safeParse({
        currentPassword: "old",
        password: "correct horse battery staple",
        confirmPassword: "correct horse battery staple",
      }).success,
    ).toBe(true);
  });

  it("builds deterministic hashed password rate-limit keys", () => {
    const addressKey = passwordAddressRateLimitKey("authentication", "203.0.113.10");
    const accountKey = passwordAccountRateLimitKey("00000000-0000-4000-8000-000000000001");
    const resetAddressKey = passwordAddressRateLimitKey("reset", "203.0.113.10");
    const resetAccountKey = passwordResetAccountRateLimitKey(
      "00000000-0000-4000-8000-000000000001",
    );
    const managementAddressKey = authManagementAddressRateLimitKey("203.0.113.10");
    const managementAccountKey = authManagementAccountRateLimitKey(
      "00000000-0000-4000-8000-000000000001",
    );

    expect(addressKey).toMatch(/^auth:password:authentication:address:/);
    expect(accountKey).toMatch(/^auth:password:account:/);
    expect(resetAddressKey).toMatch(/^auth:password:reset:address:/);
    expect(resetAccountKey).toMatch(/^auth:password:reset:account:/);
    expect(managementAddressKey).toMatch(/^auth:management:address:/);
    expect(managementAccountKey).toMatch(/^auth:management:account:/);
    const keys = [
      addressKey,
      accountKey,
      resetAddressKey,
      resetAccountKey,
      managementAddressKey,
      managementAccountKey,
    ].join(" ");
    expect(keys).not.toContain("203.0.113.10");
    expect(keys).not.toContain("00000000-0000-4000-8000-000000000001");
  });
});

import { describe, expect, it } from "vitest";

import {
  authRateLimitKeys,
  signInFormSchema,
  signUpFormSchema,
} from "@/lib/auth-validation";

describe("auth form validation", () => {
  it("normalizes valid account fields", () => {
    expect(
      signUpFormSchema.parse({
        name: "  Maya Chen  ",
        email: "  MAYA@EXAMPLE.COM ",
        password: "correct horse battery staple",
        returnTo: "/jobs/example",
      }),
    ).toEqual({
      name: "Maya Chen",
      email: "maya@example.com",
      password: "correct horse battery staple",
      returnTo: "/jobs/example",
    });
  });

  it("rejects malformed email and bcrypt-truncated passwords", () => {
    expect(
      signInFormSchema.safeParse({ email: "not-an-email", password: "correct-password" }).success,
    ).toBe(false);
    expect(
      signUpFormSchema.safeParse({
        name: "Maya Chen",
        email: "maya@example.com",
        password: "é".repeat(37),
      }).success,
    ).toBe(false);
  });

  it("builds deterministic non-PII rate limit keys", () => {
    const first = authRateLimitKeys("MAYA@example.com", "203.0.113.10");
    const second = authRateLimitKeys("maya@example.com", "203.0.113.10");

    expect(first).toEqual(second);
    expect(first).toHaveLength(2);
    expect(first.join(" ")).not.toContain("maya@example.com");
    expect(first.join(" ")).not.toContain("203.0.113.10");
  });
});

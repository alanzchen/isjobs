import { describe, expect, it } from "vitest";

import {
  authenticationRequestSchema,
  authRateLimitKey,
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

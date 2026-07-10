import { describe, expect, it } from "vitest";

import { assertSafeDatabaseSeed, assertSafeScreenshotConfig } from "./database-safety.mjs";

describe("destructive database safety", () => {
  it("accepts only an explicitly confirmed local development or test database", () => {
    expect(
      assertSafeDatabaseSeed({
        confirmation: "ISJOBS_LOCAL_ONLY",
        databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
        seedPassword: "local-password",
      }),
    ).toMatchObject({ databaseName: "isjobs_dev", hostname: "127.0.0.1" });
  });

  it.each([
    ["remote host", "postgres://user:password@db.example.com/isjobs_dev", "ISJOBS_LOCAL_ONLY", "local-password"],
    ["production database", "postgres://user:password@localhost/isjobs", "ISJOBS_LOCAL_ONLY", "local-password"],
    ["missing confirmation", "postgres://user:password@localhost/isjobs_test", "", "local-password"],
    ["missing seed password", "postgres://user:password@localhost/isjobs_test", "ISJOBS_LOCAL_ONLY", ""],
  ])("rejects %s", (_caseName, databaseUrl, confirmation, seedPassword) => {
    expect(() => assertSafeDatabaseSeed({ confirmation, databaseUrl, seedPassword })).toThrow();
  });
});

describe("screenshot safety", () => {
  it("accepts loopback application URLs with environment-provided credentials and browser", () => {
    expect(
      assertSafeScreenshotConfig({
        appUrl: "http://localhost:3000",
        browserExecutablePath: "/usr/bin/chromium",
        memberEmail: "member@example.com",
        moderatorEmail: "moderator@example.com",
        password: "local-password",
      }),
    ).toMatchObject({ hostname: "localhost" });
  });

  it("rejects remote application URLs and missing secrets", () => {
    expect(() =>
      assertSafeScreenshotConfig({
        appUrl: "https://isjobs.example.com",
        browserExecutablePath: "/usr/bin/chromium",
        memberEmail: "member@example.com",
        moderatorEmail: "moderator@example.com",
        password: "local-password",
      }),
    ).toThrow("Screenshot capture is restricted to loopback application URLs");
    expect(() =>
      assertSafeScreenshotConfig({
        appUrl: "http://localhost:3000",
        browserExecutablePath: "",
        memberEmail: "",
        moderatorEmail: "",
        password: "",
      }),
    ).toThrow("Screenshot credentials and browser path are required");
  });
});

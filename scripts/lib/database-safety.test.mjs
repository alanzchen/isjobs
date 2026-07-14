import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  assertSafeDatabaseSeed,
  assertSafePasskeySmokeConfig,
  assertSafeScreenshotConfig,
} from "./database-safety.mjs";

describe("destructive database safety", () => {
  it("accepts only an explicitly confirmed local development or test database", () => {
    expect(
      assertSafeDatabaseSeed({
        confirmation: "ISJOBS_LOCAL_ONLY",
        databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
      }),
    ).toMatchObject({ databaseName: "isjobs_dev", hostname: "127.0.0.1" });
  });

  it.each([
    ["remote host", "postgres://user:password@db.example.com/isjobs_dev", "ISJOBS_LOCAL_ONLY"],
    ["production database", "postgres://user:password@localhost/isjobs", "ISJOBS_LOCAL_ONLY"],
    ["missing confirmation", "postgres://user:password@localhost/isjobs_test", ""],
  ])("rejects %s", (_caseName, databaseUrl, confirmation) => {
    expect(() => assertSafeDatabaseSeed({ confirmation, databaseUrl })).toThrow();
  });
});

describe("screenshot safety", () => {
  it("accepts loopback application URLs with environment-provided credentials and browser", () => {
    expect(
      assertSafeScreenshotConfig({
        appUrl: "http://localhost:3000",
        browserExecutablePath: "/usr/bin/chromium",
        databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
      }),
    ).toMatchObject({ hostname: "localhost" });
  });

  it("rejects remote application URLs and missing secrets", () => {
    expect(() =>
      assertSafeScreenshotConfig({
        appUrl: "https://isjobs.example.com",
        browserExecutablePath: "/usr/bin/chromium",
        databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
      }),
    ).toThrow("Screenshot capture is restricted to loopback application URLs");
    expect(() =>
      assertSafeScreenshotConfig({
        appUrl: "http://localhost:3000",
        browserExecutablePath: "",
        databaseUrl: "postgres://user:password@127.0.0.1:5432/isjobs_dev",
      }),
    ).toThrow("A browser executable path is required");
  });

  it("keeps local seed and screenshot automation credential-free", async () => {
    const projectRoot = path.resolve(import.meta.dirname, "../..");
    const sources = await Promise.all([
      readFile(path.join(projectRoot, "scripts/seed.mjs"), "utf8"),
      readFile(path.join(projectRoot, "scripts/capture-screenshots.mjs"), "utf8"),
    ]);
    const source = sources.join("\n");

    expect(source).not.toMatch(/SEED_PASSWORD|SCREENSHOT_(MEMBER|MODERATOR)_EMAIL|SCREENSHOT_PASSWORD/);
    expect(source).not.toContain("users.email");
    expect(source).not.toContain('getByLabel("Password")');
  });
});

describe("passkey browser smoke safety", () => {
  it("requires loopback app and disposable database targets", () => {
    expect(
      assertSafePasskeySmokeConfig({
        appUrl: "http://127.0.0.1:3000",
        browserExecutablePath: "/usr/bin/chromium",
        databaseUrl: "postgres://user:password@localhost/isjobs_test",
      }),
    ).toMatchObject({ hostname: "127.0.0.1" });

    expect(() =>
      assertSafePasskeySmokeConfig({
        appUrl: "https://jobs.example.edu",
        browserExecutablePath: "/usr/bin/chromium",
        databaseUrl: "postgres://user:password@localhost/isjobs_test",
      }),
    ).toThrow("Passkey smoke test is restricted to loopback application URLs");
  });
});

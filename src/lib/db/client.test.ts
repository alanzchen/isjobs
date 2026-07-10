import { afterEach, describe, expect, it, vi } from "vitest";

import { shouldUseSampleData } from "@/lib/db/client";

describe("database configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows sample data without DATABASE_URL in development and tests", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");

    expect(shouldUseSampleData()).toBe(true);
  });

  it("fails closed without DATABASE_URL in production", () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");

    expect(() => shouldUseSampleData()).toThrow("DATABASE_URL is required in production");
  });

  it("uses the configured database in production", () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    vi.stubEnv("NODE_ENV", "production");

    expect(shouldUseSampleData()).toBe(false);
  });
});

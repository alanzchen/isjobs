import { afterEach, describe, expect, it, vi } from "vitest";

const { postgresMock } = vi.hoisted(() => ({
  postgresMock: vi.fn(() => ({ unsafe: vi.fn() })),
}));

vi.mock("postgres", () => ({ default: postgresMock }));

import { getSql, shouldUseSampleData } from "@/lib/db/client";

describe("database configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    postgresMock.mockClear();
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

  it("uses a bounded serverless pool with short-lived idle connections", () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");

    getSql();

    expect(postgresMock).toHaveBeenCalledWith("postgres://localhost/isjobs_test", {
      max: 5,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 10,
      max_lifetime: 60 * 30,
    });
  });
});

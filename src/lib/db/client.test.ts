import { afterEach, describe, expect, it, vi } from "vitest";

const { postgresMock } = vi.hoisted(() => ({
  postgresMock: vi.fn(() => ({ unsafe: vi.fn() })),
}));

vi.mock("postgres", () => ({ default: postgresMock }));

import {
  DatabaseQueryTimeoutError,
  executeQueryWithDeadline,
  getSql,
  shouldUseSampleData,
} from "@/lib/db/client";

describe("database configuration", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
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
      max: 2,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 5,
      max_lifetime: 60 * 30,
    });
  });

  it("cancels a query that exceeds the whole-query deadline", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const query = Object.assign(new Promise<never>(() => undefined), { cancel });

    const result = executeQueryWithDeadline("public.test-read", query, 25);
    const rejection = expect(result).rejects.toMatchObject({
      name: "DatabaseQueryTimeoutError",
      code: "DATABASE_QUERY_TIMEOUT",
      operation: "public.test-read",
      timeoutMs: 25,
    });
    await vi.advanceTimersByTimeAsync(25);

    await rejection;
    expect(cancel).toHaveBeenCalledOnce();
    expect(telemetry).toHaveBeenCalledWith("Database query deadline exceeded", {
      operation: "public.test-read",
      timeoutMs: 25,
      elapsedMs: 25,
    });
  });

  it("returns a completed query without cancellation or timeout telemetry", async () => {
    const cancel = vi.fn();
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const query = Object.assign(Promise.resolve([{ id: "row_1" }]), { cancel });

    await expect(executeQueryWithDeadline("public.test-read", query, 25)).resolves.toEqual([
      { id: "row_1" },
    ]);
    expect(cancel).not.toHaveBeenCalled();
    expect(telemetry).not.toHaveBeenCalled();
  });

  it("exposes a stable timeout error type without query text or parameters", () => {
    const error = new DatabaseQueryTimeoutError("public.test-read", 10_000);

    expect(error).toMatchObject({
      name: "DatabaseQueryTimeoutError",
      code: "DATABASE_QUERY_TIMEOUT",
      operation: "public.test-read",
      timeoutMs: 10_000,
    });
    expect(error.message).toBe("Database query public.test-read exceeded its 10000ms deadline");
  });
});

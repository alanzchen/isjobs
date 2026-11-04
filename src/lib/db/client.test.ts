import { after } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  postgres: vi.fn(),
  connectionString: vi.fn(),
  requestContext: vi.fn(),
}));
vi.mock("postgres", () => ({ default: mocks.postgres }));
vi.mock("@/lib/cloudflare", () => ({ databaseConnectionString: mocks.connectionString, databaseRequestContext: mocks.requestContext }));

import {
  closeNodeDatabasePools,
  executeQueryWithDeadline,
  getSql,
  shouldUseSampleData,
  withFreshTransaction,
} from "@/lib/db/client";

function client() {
  const sql = vi.fn().mockResolvedValue([]);
  return Object.assign(sql, {
    end: vi.fn().mockResolvedValue(undefined),
    begin: vi.fn(async (callback: (transaction: typeof sql) => Promise<unknown>) => callback(sql)),
  });
}

function requestContext() {
  const tasks: Promise<unknown>[] = [];
  const cleanup: Array<() => Promise<void>> = [];
  return {
    waitUntil: vi.fn((task: Promise<unknown>) => tasks.push(task)),
    onRequestCleanup: vi.fn((task: () => Promise<void>) => cleanup.push(task)),
    async finish() {
      await Promise.all(tasks);
      await Promise.all(cleanup.map((task) => task()));
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requestContext.mockReturnValue(undefined);
  mocks.connectionString.mockReturnValue("postgres://user:password@localhost/isjobs_test");
});
afterEach(async () => {
  await closeNodeDatabasePools();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("database lifecycle", () => {
  it("fails closed without a database in production", () => {
    mocks.connectionString.mockReturnValue(undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect(() => shouldUseSampleData()).toThrow("DATABASE_URL is required in production");
    vi.stubEnv("NODE_ENV", "development");
    expect(shouldUseSampleData()).toBe(true);
  });

  it("reuses bounded Node pools outside a real Next request scope", async () => {
    // Keep next/server unmocked: the previous unconditional after() fails here.
    expect(() => after(() => undefined)).toThrow(/outside a request scope/);
    const direct = client();
    const read = client();
    mocks.postgres.mockReturnValueOnce(direct).mockReturnValueOnce(read);
    expect(getSql()).toBe(direct);
    expect(getSql()).toBe(direct);
    await executeQueryWithDeadline("build.read", async (sql) => {
      expect(sql).toBe(read);
      return ["row"];
    });
    await executeQueryWithDeadline("build.second-read", async (sql) => {
      expect(sql).toBe(read);
      return [];
    });
    expect(mocks.postgres).toHaveBeenCalledTimes(2);
    expect(mocks.postgres.mock.calls[0][1]).toMatchObject({ max: 1, max_pipeline: 1 });
    expect(mocks.postgres.mock.calls[1][1]).toMatchObject({ max: 2, max_pipeline: 0 });
    expect(read.end).not.toHaveBeenCalled();
    await closeNodeDatabasePools();
    expect(direct.end).toHaveBeenCalledOnce();
    expect(read.end).toHaveBeenCalledOnce();
  });

  it("reuses direct sockets only inside the same Worker request", async () => {
    const first = client();
    const second = client();
    const firstRequest = requestContext();
    const secondRequest = requestContext();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    mocks.requestContext.mockReturnValue(firstRequest);
    expect(getSql()).toBe(first);
    expect(getSql()).toBe(first);
    mocks.requestContext.mockReturnValue(secondRequest);
    expect(getSql()).toBe(second);
    await firstRequest.finish();
    expect(first.end).toHaveBeenCalledOnce();
    expect(second.end).not.toHaveBeenCalled();
    await secondRequest.finish();
    expect(second.end).toHaveBeenCalledOnce();
  });

  it("fails closed for a Worker context without request cleanup instead of sharing Node sockets", async () => {
    mocks.requestContext.mockReturnValue({ waitUntil: vi.fn() });
    expect(() => getSql()).toThrow(/request cleanup context/);
    await expect(executeQueryWithDeadline("read", async () => [])).rejects.toThrow(/request cleanup context/);
    expect(mocks.postgres).not.toHaveBeenCalled();
  });

  it("shares one read pool for concurrent and sequential reads within a Worker request", async () => {
    const context = requestContext();
    mocks.requestContext.mockReturnValue(context);
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    let resolve!: (value: string[]) => void;
    const pending = new Promise<string[]>((r) => { resolve = r; });
    const firstRead = executeQueryWithDeadline("first", (actual) => { expect(actual).toBe(sql); return pending; });
    await executeQueryWithDeadline("second", async (actual) => { expect(actual).toBe(sql); return ["second"]; });
    await executeQueryWithDeadline("third", async (actual) => { expect(actual).toBe(sql); return ["third"]; });
    expect(sql.end).not.toHaveBeenCalled();
    expect(mocks.postgres).toHaveBeenCalledOnce();
    expect(context.onRequestCleanup).toHaveBeenCalledOnce();
    resolve(["first"]);
    await firstRead;
    expect(sql.end).not.toHaveBeenCalled();
    await context.finish();
    expect(sql.end).toHaveBeenCalledOnce();
  });

  it("keeps read pools from concurrent Worker requests isolated", async () => {
    const firstContext = requestContext();
    const secondContext = requestContext();
    const first = client();
    const second = client();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    mocks.requestContext.mockReturnValue(firstContext);
    await executeQueryWithDeadline("first", async (actual) => { expect(actual).toBe(first); return []; });
    mocks.requestContext.mockReturnValue(secondContext);
    await executeQueryWithDeadline("second", async (actual) => { expect(actual).toBe(second); return []; });
    await firstContext.finish();
    expect(first.end).toHaveBeenCalledOnce();
    expect(second.end).not.toHaveBeenCalled();
    await secondContext.finish();
  });

  it("keeps a timed-out operation alive without replaying it or closing its pool early", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const context = requestContext();
    mocks.requestContext.mockReturnValue(context);
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    let resolve!: (value: string[]) => void;
    const pending = new Promise<string[]>((r) => { resolve = r; });
    const query = vi.fn(() => pending);
    const result = executeQueryWithDeadline("public.read", query, 25);
    const rejection = expect(result).rejects.toMatchObject({ code: "DATABASE_QUERY_TIMEOUT", source: "application" });
    await vi.advanceTimersByTimeAsync(25);
    await rejection;
    const cleanup = context.finish();
    expect(sql.end).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    resolve(["late"]);
    await cleanup;
    expect(sql.end).toHaveBeenCalledOnce();
  });

  it("retries only a connection failure, once, with a replacement pool", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const first = client();
    const second = client();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const reset = Object.assign(new Error("reset"), { code: "ECONNRESET" });
    const query = vi.fn().mockRejectedValueOnce(reset).mockResolvedValueOnce(["row"]);
    await expect(executeQueryWithDeadline("public.read", query)).resolves.toEqual(["row"]);
    expect(query).toHaveBeenNthCalledWith(1, first);
    expect(query).toHaveBeenNthCalledWith(2, second);
    expect(first.end).toHaveBeenCalledOnce();
    expect(second.end).not.toHaveBeenCalled();
  });

  it("does not close a retired pool while another read still uses it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const first = client();
    const replacement = client();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(replacement);
    let resolve!: () => void;
    const pending = new Promise<void>((r) => { resolve = r; });
    const longRead = executeQueryWithDeadline("slow", () => pending);
    const query = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error("reset"), { code: "ECONNRESET" }))
      .mockResolvedValueOnce([]);
    await executeQueryWithDeadline("retry", query);
    expect(first.end).not.toHaveBeenCalled();
    expect(query).toHaveBeenNthCalledWith(2, replacement);
    resolve();
    await longRead;
    expect(first.end).toHaveBeenCalledOnce();
  });

  it.each(["22P02", "57014"])("never replays SQL errors (%s)", async (code) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    const error = Object.assign(new Error("statement failed"), { code });
    const query = vi.fn().mockRejectedValue(error);
    await expect(executeQueryWithDeadline("public.read", query)).rejects.toMatchObject({
      code: code === "57014" ? "DATABASE_QUERY_TIMEOUT" : code,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(sql.end).not.toHaveBeenCalled();
  });

  it("preserves transaction-local timeouts and closes after rollback", async () => {
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    const failure = new Error("rollback");
    await expect(withFreshTransaction("write", async () => { throw failure; }, 2500)).rejects.toBe(failure);
    expect(sql.mock.calls[0][1]).toBe("2500");
    expect(sql.end).toHaveBeenCalledOnce();
  });
});

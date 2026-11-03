import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  postgres: vi.fn(),
  after: vi.fn(),
  connectionString: vi.fn(),
  requestContext: vi.fn(),
}));
vi.mock("postgres", () => ({ default: mocks.postgres }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/cloudflare", () => ({ databaseConnectionString: mocks.connectionString, databaseRequestContext: mocks.requestContext }));

import { executeQueryWithDeadline, getSql, shouldUseSampleData, withFreshTransaction } from "@/lib/db/client";

function client() {
  const sql = vi.fn().mockResolvedValue([]);
  return Object.assign(sql, {
    end: vi.fn().mockResolvedValue(undefined),
    begin: vi.fn(async (callback: (transaction: typeof sql) => Promise<unknown>) => callback(sql)),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestContext.mockReturnValue(undefined);
  mocks.connectionString.mockReturnValue("postgres://user:password@localhost/isjobs_test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Worker database lifecycle", () => {
  it("fails closed without a database in production", () => {
    mocks.connectionString.mockReturnValue(undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect(() => shouldUseSampleData()).toThrow("DATABASE_URL is required in production");
    vi.stubEnv("NODE_ENV", "development");
    expect(shouldUseSampleData()).toBe(true);
  });

  it("never shares direct clients and closes them after the response", async () => {
    const first = client();
    const second = client();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    expect(getSql()).toBe(first);
    expect(getSql()).toBe(second);
    expect(first.end).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0]();
    await mocks.after.mock.calls[1][0]();
    expect(first.end).toHaveBeenCalledOnce();
    expect(second.end).toHaveBeenCalledOnce();
  });

  it("reuses direct sockets only inside the same Worker request", async () => {
    const first = client();
    const second = client();
    const firstRequest = {};
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    mocks.requestContext.mockReturnValue(firstRequest);
    expect(getSql()).toBe(first);
    expect(getSql()).toBe(first);
    mocks.requestContext.mockReturnValue({});
    expect(getSql()).toBe(second);
    await mocks.after.mock.calls[0][0]();
    expect(first.end).toHaveBeenCalledOnce();
    expect(second.end).not.toHaveBeenCalled();
  });

  it("closes a successful read before returning and tracks its lifetime", async () => {
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    await expect(executeQueryWithDeadline("public.read", async () => ["row"])).resolves.toEqual(["row"]);
    expect(sql.end).toHaveBeenCalledOnce();
    await expect(mocks.after.mock.calls[0][0]).resolves.toBeUndefined();
    expect(mocks.postgres.mock.calls[0][1]).toMatchObject({ prepare: false, max_pipeline: 0 });
  });

  it("keeps concurrent reads isolated, including cleanup", async () => {
    const first = client();
    const second = client();
    mocks.postgres.mockReturnValueOnce(first).mockReturnValueOnce(second);
    let resolve!: (value: string[]) => void;
    const pending = new Promise<string[]>((r) => { resolve = r; });
    const firstRead = executeQueryWithDeadline("first", () => pending);
    await executeQueryWithDeadline("second", async () => ["second"]);
    expect(first.end).not.toHaveBeenCalled();
    expect(second.end).toHaveBeenCalledOnce();
    resolve(["first"]);
    await firstRead;
    expect(first.end).toHaveBeenCalledOnce();
  });

  it("keeps cleanup alive after an application deadline without replaying the query", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    let resolve!: (value: string[]) => void;
    const pending = new Promise<string[]>((r) => { resolve = r; });
    const query = vi.fn(() => pending);
    const result = executeQueryWithDeadline("public.read", query, 25);
    const rejection = expect(result).rejects.toMatchObject({ code: "DATABASE_QUERY_TIMEOUT", source: "application" });
    await vi.advanceTimersByTimeAsync(25);
    await rejection;
    expect(sql.end).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    resolve(["late"]);
    await mocks.after.mock.calls[0][0];
    expect(sql.end).toHaveBeenCalledOnce();
  });

  it("retries only a connection failure, once, with a new client", async () => {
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
    expect(second.end).toHaveBeenCalledOnce();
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
    expect(sql.end).toHaveBeenCalledOnce();
  });

  it("preserves transaction-local timeouts and closes after rollback", async () => {
    const sql = client();
    mocks.postgres.mockReturnValue(sql);
    const failure = new Error("rollback");
    await expect(withFreshTransaction("write", async () => { throw failure; }, 2500)).rejects.toBe(failure);
    expect(sql.mock.calls[0][1]).toBe("2500");
    expect(sql.end).toHaveBeenCalledOnce();
    expect(mocks.after).not.toHaveBeenCalled();
  });
});

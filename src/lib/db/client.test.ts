import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { postgresMock } = vi.hoisted(() => ({
  postgresMock: vi.fn(),
}));

vi.mock("postgres", () => ({ default: postgresMock }));

type MockSql = ReturnType<typeof makeSql>;

describe("database configuration", () => {
  beforeEach(() => {
    vi.resetModules();
    postgresMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("allows sample data without DATABASE_URL in development and tests", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "development");
    const { shouldUseSampleData } = await import("@/lib/db/client");

    expect(shouldUseSampleData()).toBe(true);
  });

  it("fails closed without DATABASE_URL in production", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    const { shouldUseSampleData } = await import("@/lib/db/client");

    expect(() => shouldUseSampleData()).toThrow("DATABASE_URL is required in production");
  });

  it("uses the configured database in production", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    vi.stubEnv("NODE_ENV", "production");
    const { shouldUseSampleData } = await import("@/lib/db/client");

    expect(shouldUseSampleData()).toBe(false);
  });

  it("keeps separate bounded read and direct clients", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const direct = makeSql();
    const read = makeSql();
    postgresMock
      .mockReturnValueOnce(direct)
      .mockReturnValueOnce(read);
    const { executeQueryWithDeadline, getSql } = await import("@/lib/db/client");
    const queryFactory = vi.fn(async () => ["row"]);

    expect(getSql()).toBe(direct);
    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).resolves.toEqual(["row"]);

    expect(postgresMock).toHaveBeenCalledTimes(2);
    expect(postgresMock.mock.calls).toEqual([
      [
        "postgres://localhost/isjobs_test",
        {
          max: 1,
          prepare: false,
          idle_timeout: 20,
          connect_timeout: 5,
          max_lifetime: 60 * 30,
          max_pipeline: 1,
        },
      ],
      [
        "postgres://localhost/isjobs_test",
        {
          max: 1,
          prepare: false,
          idle_timeout: 20,
          connect_timeout: 5,
          max_lifetime: 60 * 30,
          max_pipeline: 0,
        },
      ],
    ]);
    for (const call of postgresMock.mock.calls) {
      expect(call[1]).not.toHaveProperty("connection");
    }
    expect(queryFactory).toHaveBeenCalledWith(read);
  });

  it("considers a new read client fresh and invokes the factory once", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const queryFactory = vi.fn(async () => [{ id: "row_1" }]);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).resolves.toEqual([{ id: "row_1" }]);

    expect(queryFactory).toHaveBeenCalledOnce();
    expect(queryFactory).toHaveBeenCalledWith(sql);
    expect(sql).not.toHaveBeenCalled();
  });

  it("retires a timed-out read generation after its query settles", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const cancel = vi.fn();
    const staleQuery = deferred<string[]>();
    const query = Object.assign(staleQuery.promise, { cancel });
    const queryFactory = vi.fn(() => query);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const result = executeQueryWithDeadline("public.test-read", queryFactory, 25);
    const rejection = expect(result).rejects.toMatchObject({
      name: "DatabaseQueryTimeoutError",
      code: "DATABASE_QUERY_TIMEOUT",
      operation: "public.test-read",
      timeoutMs: 25,
      source: "application",
    });
    await vi.advanceTimersByTimeAsync(25);

    await rejection;
    expect(queryFactory).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    expect(stale.end).not.toHaveBeenCalled();
    expect(telemetry).toHaveBeenCalledWith("Database query deadline exceeded", {
      operation: "public.test-read",
      timeoutMs: 25,
      elapsedMs: 25,
      source: "application",
    });

    const freshFactory = vi.fn(async () => ["fresh"]);
    await expect(
      executeQueryWithDeadline("public.next-read", freshFactory),
    ).resolves.toEqual(["fresh"]);
    expect(freshFactory).toHaveBeenCalledWith(fresh);
    expect(postgresMock).toHaveBeenCalledTimes(2);

    staleQuery.resolve(["late"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.end).toHaveBeenCalledOnce();
    expect(stale.end).toHaveBeenCalledWith({ timeout: 0 });
  });

  it("does not destroy concurrent reads when one caller times out", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const expiredQuery = deferred<string[]>();
    const concurrentQuery = deferred<string[]>();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const expired = executeQueryWithDeadline(
      "public.expired",
      () => expiredQuery.promise,
      25,
    );
    const concurrent = executeQueryWithDeadline(
      "public.concurrent",
      () => concurrentQuery.promise,
      100,
    );
    const expiredRejection = expect(expired).rejects.toMatchObject({
      operation: "public.expired",
      timeoutMs: 25,
      source: "application",
    });

    await vi.advanceTimersByTimeAsync(25);
    await expiredRejection;
    expect(stale.end).not.toHaveBeenCalled();

    concurrentQuery.resolve(["concurrent"]);
    await expect(concurrent).resolves.toEqual(["concurrent"]);
    expect(stale.end).not.toHaveBeenCalled();

    await expect(
      executeQueryWithDeadline("public.fresh", async () => ["fresh"]),
    ).resolves.toEqual(["fresh"]);
    expect(postgresMock).toHaveBeenCalledTimes(2);

    expiredQuery.resolve(["late"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(stale.end).toHaveBeenCalledOnce();
    expect(stale.end).toHaveBeenCalledWith({ timeout: 0 });
  });

  it("returns a completed read without timeout telemetry", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline(
        "public.test-read",
        async () => [{ id: "row_1" }],
        25,
      ),
    ).resolves.toEqual([{ id: "row_1" }]);
    expect(telemetry).not.toHaveBeenCalled();
    expect(sql.end).not.toHaveBeenCalled();
  });

  it("translates SQLSTATE 57014 without replaying the primary read", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const statementTimeout = Object.assign(
      new Error("canceling statement due to statement timeout"),
      { code: "57014" },
    );
    const queryFactory = vi.fn(() => Promise.reject(statementTimeout));
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory, 10_000),
    ).rejects.toMatchObject({
      name: "DatabaseQueryTimeoutError",
      code: "DATABASE_QUERY_TIMEOUT",
      operation: "public.test-read",
      timeoutMs: 10_000,
      source: "database",
    });
    expect(queryFactory).toHaveBeenCalledOnce();
    expect(sql.end).not.toHaveBeenCalled();
    expect(telemetry).toHaveBeenCalledWith("Database query deadline exceeded", {
      operation: "public.test-read",
      timeoutMs: 10_000,
      elapsedMs: expect.any(Number),
      source: "database",
      sqlState: "57014",
    });
  });

  it("probes the non-pipelined read connection and shares the probe", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const probe = deferred<Array<{ alive: number }>>();
    const sql = makeSql(() => probe.promise);
    postgresMock.mockReturnValue(sql);
    const firstFactory = vi.fn(async () => ["first"]);
    const secondFactory = vi.fn(async () => ["second"]);
    const {
      databaseLivenessIdleThresholdMs,
      executeQueryWithDeadline,
    } = await import("@/lib/db/client");
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);

    const first = executeQueryWithDeadline("public.first", firstFactory);
    const second = executeQueryWithDeadline("public.second", secondFactory);

    expect(sql).toHaveBeenCalledOnce();
    expect(renderSqlCalls(sql)).toEqual(["select 1 as alive"]);
    expect(firstFactory).not.toHaveBeenCalled();
    expect(secondFactory).not.toHaveBeenCalled();

    probe.resolve([{ alive: 1 }]);
    await expect(Promise.all([first, second])).resolves.toEqual([
      ["first"],
      ["second"],
    ]);
    expect(firstFactory).toHaveBeenCalledOnce();
    expect(secondFactory).toHaveBeenCalledOnce();
    expect(firstFactory).toHaveBeenCalledWith(sql);
    expect(secondFactory).toHaveBeenCalledWith(sql);
  });

  it("uses successful wrapped reads to postpone the next idle probe", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const {
      databaseLivenessIdleThresholdMs,
      executeQueryWithDeadline,
    } = await import("@/lib/db/client");
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);

    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs - 1_000);
    await executeQueryWithDeadline("public.first", async () => ["first"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs - 1_000);
    await executeQueryWithDeadline("public.second", async () => ["second"]);
    expect(sql).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);
    await executeQueryWithDeadline("public.third", async () => ["third"]);
    expect(sql).toHaveBeenCalledOnce();
  });

  it("never closes the direct client when a stale read generation is replaced", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const direct = makeSql();
    const staleRead = makeSql(() => new Promise<never>(() => undefined));
    const freshRead = makeSql();
    postgresMock
      .mockReturnValueOnce(direct)
      .mockReturnValueOnce(staleRead)
      .mockReturnValueOnce(freshRead);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const {
      databaseLivenessIdleThresholdMs,
      databaseLivenessTimeoutMs,
      executeQueryWithDeadline,
      getSql,
    } = await import("@/lib/db/client");
    expect(getSql()).toBe(direct);
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);

    const result = executeQueryWithDeadline(
      "public.test-read",
      async () => ["fresh"],
    );
    await vi.advanceTimersByTimeAsync(databaseLivenessTimeoutMs);

    await expect(result).resolves.toEqual(["fresh"]);
    expect(staleRead.end).toHaveBeenCalledOnce();
    expect(direct.end).not.toHaveBeenCalled();
    expect(getSql()).toBe(direct);
  });

  it("retires one stale generation and runs waiters once on one fresh generation", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql(() => new Promise<never>(() => undefined));
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const firstFactory = vi.fn(async () => ["first"]);
    const secondFactory = vi.fn(async () => ["second"]);
    const {
      databaseLivenessIdleThresholdMs,
      databaseLivenessTimeoutMs,
      executeQueryWithDeadline,
    } = await import("@/lib/db/client");
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);

    const results = Promise.all([
      executeQueryWithDeadline("public.first", firstFactory),
      executeQueryWithDeadline("public.second", secondFactory),
    ]);
    expect(stale).toHaveBeenCalledOnce();
    expect(firstFactory).not.toHaveBeenCalled();
    expect(secondFactory).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(databaseLivenessTimeoutMs);

    await expect(results).resolves.toEqual([["first"], ["second"]]);
    expect(stale.end).toHaveBeenCalledOnce();
    expect(fresh.end).not.toHaveBeenCalled();
    expect(firstFactory).toHaveBeenCalledOnce();
    expect(secondFactory).toHaveBeenCalledOnce();
    expect(firstFactory).toHaveBeenCalledWith(fresh);
    expect(secondFactory).toHaveBeenCalledWith(fresh);
    expect(postgresMock).toHaveBeenCalledTimes(2);
    expect(telemetry).toHaveBeenCalledTimes(1);
    expect(telemetry).toHaveBeenCalledWith("Database client liveness check failed", {
      operation: "public.first",
      timeoutMs: databaseLivenessTimeoutMs,
      elapsedMs: databaseLivenessTimeoutMs,
      reason: "timeout",
    });
  });

  it("does not discard a fresh generation created while the stale client closes", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const close = deferred<void>();
    const stale = makeSql(() => new Promise<never>(() => undefined));
    stale.end.mockReturnValue(close.promise);
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const firstFactory = vi.fn(async () => ["first"]);
    const secondFactory = vi.fn(async () => ["second"]);
    const {
      databaseLivenessIdleThresholdMs,
      databaseLivenessTimeoutMs,
      executeQueryWithDeadline,
    } = await import("@/lib/db/client");
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);

    const first = executeQueryWithDeadline("public.first", firstFactory);
    await vi.advanceTimersByTimeAsync(databaseLivenessTimeoutMs);
    expect(stale.end).toHaveBeenCalledOnce();

    const second = executeQueryWithDeadline("public.second", secondFactory);
    await expect(second).resolves.toEqual(["second"]);
    expect(secondFactory).toHaveBeenCalledWith(fresh);

    close.resolve();
    await expect(first).resolves.toEqual(["first"]);
    expect(firstFactory).toHaveBeenCalledWith(fresh);
    expect(postgresMock).toHaveBeenCalledTimes(2);
  });

  it("does not start a read after its deadline expires during preflight", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql(() => new Promise<never>(() => undefined));
    postgresMock.mockReturnValue(stale);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const queryFactory = vi.fn(async () => ["too late"]);
    const {
      databaseLivenessIdleThresholdMs,
      databaseLivenessTimeoutMs,
      executeQueryWithDeadline,
    } = await import("@/lib/db/client");
    await executeQueryWithDeadline("public.warm", async () => ["warm"]);
    await vi.advanceTimersByTimeAsync(databaseLivenessIdleThresholdMs);

    const result = executeQueryWithDeadline("public.test-read", queryFactory, 25);
    const rejection = expect(result).rejects.toMatchObject({
      operation: "public.test-read",
      timeoutMs: 25,
      source: "application",
    });
    await vi.advanceTimersByTimeAsync(25);

    await rejection;
    expect(queryFactory).not.toHaveBeenCalled();
    expect(stale.end).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(databaseLivenessTimeoutMs - 25);
    expect(queryFactory).not.toHaveBeenCalled();
    expect(stale.end).toHaveBeenCalledOnce();
    expect(postgresMock).toHaveBeenCalledOnce();
    expect(telemetry).toHaveBeenCalledTimes(2);
  });

  it("does not recycle or retry after a primary read starts and fails", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const connectionError = Object.assign(new Error("connection reset"), {
      code: "ECONNRESET",
    });
    const queryFactory = vi.fn(() => Promise.reject(connectionError));
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).rejects.toBe(connectionError);

    expect(queryFactory).toHaveBeenCalledOnce();
    expect(sql.end).not.toHaveBeenCalled();
    expect(postgresMock).toHaveBeenCalledOnce();
  });

  it("runs moderation writes in a fresh transaction with a local statement timeout", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const transactionFactory = vi.fn(async () => ({ slug: "job-slug" }));
    const { withFreshTransaction } = await import("@/lib/db/client");

    await expect(
      withFreshTransaction("moderation.update-job", transactionFactory, 2_500),
    ).resolves.toEqual({ slug: "job-slug" });

    expect(sql.begin).toHaveBeenCalledOnce();
    expect(transactionFactory).toHaveBeenCalledOnce();
    expect(transactionFactory).toHaveBeenCalledWith(sql);
    expect(renderSqlCalls(sql)).toEqual([
      "select set_config( 'statement_timeout', $, true )",
    ]);
    expect(sql.mock.calls[0]?.[1]).toBe("2500");
    expect(sql.end).toHaveBeenCalledOnce();
    expect(sql.end).toHaveBeenCalledWith({ timeout: 0 });
  });

  it("maps a fresh transaction statement timeout and still closes the client", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const statementTimeout = Object.assign(
      new Error("canceling statement due to statement timeout"),
      { code: "57014" },
    );
    const sql = makeSql((call) => (
      call === 0
        ? Promise.resolve([{ set_config: "10000" }])
        : Promise.reject(statementTimeout)
    ));
    postgresMock.mockReturnValue(sql);
    const telemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { withFreshTransaction } = await import("@/lib/db/client");

    await expect(
      withFreshTransaction(
        "moderation.update-job",
        async (transaction) => transaction`update jobs set updated_at = now()`,
      ),
    ).rejects.toMatchObject({
      operation: "moderation.update-job",
      timeoutMs: 10_000,
      source: "database",
    });

    expect(sql.end).toHaveBeenCalledOnce();
    expect(telemetry).toHaveBeenCalledWith("Database query deadline exceeded", {
      operation: "moderation.update-job",
      timeoutMs: 10_000,
      elapsedMs: expect.any(Number),
      source: "database",
      sqlState: "57014",
    });
  });

  it("exposes a stable timeout error without query text or parameters", async () => {
    const { DatabaseQueryTimeoutError } = await import("@/lib/db/client");
    const error = new DatabaseQueryTimeoutError("public.test-read", 10_000);

    expect(error).toMatchObject({
      name: "DatabaseQueryTimeoutError",
      code: "DATABASE_QUERY_TIMEOUT",
      operation: "public.test-read",
      timeoutMs: 10_000,
      source: "application",
    });
    expect(error.message).toBe("Database query public.test-read exceeded its 10000ms deadline");
  });
});

function makeSql(
  queryFactory: (call: number) => PromiseLike<unknown> = () => (
    Promise.resolve([{ alive: 1 }])
  ),
) {
  let call = 0;
  const sql = vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
    void strings;
    void values;
    const result = queryFactory(call);
    call += 1;
    return result;
  });
  return Object.assign(sql, {
    begin: vi.fn(async (callback: (transaction: typeof sql) => Promise<unknown>) => (
      callback(sql)
    )),
    end: vi.fn(async (options?: { timeout?: number }) => {
      void options;
    }),
  });
}

function renderSqlCalls(sql: MockSql): string[] {
  return sql.mock.calls.map((call) => {
    const strings = call[0] as unknown as TemplateStringsArray;
    return Array.from(strings).join("$").replace(/\s+/g, " ").trim();
  });
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

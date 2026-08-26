import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  attachDatabasePoolMock,
  poolReleaseMock,
  postgresMock,
  trackedReadPromises,
  waitUntilMock,
} = vi.hoisted(() => ({
  attachDatabasePoolMock: vi.fn(),
  poolReleaseMock: vi.fn(),
  postgresMock: vi.fn(),
  trackedReadPromises: [] as Promise<unknown>[],
  waitUntilMock: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({
  attachDatabasePool: attachDatabasePoolMock,
  waitUntil: waitUntilMock,
}));
vi.mock("postgres", () => ({ default: postgresMock }));

type MockSql = ReturnType<typeof makeSql>;

describe("database configuration", () => {
  beforeEach(() => {
    vi.resetModules();
    attachDatabasePoolMock.mockReset();
    poolReleaseMock.mockReset();
    trackedReadPromises.length = 0;
    waitUntilMock.mockReset();
    waitUntilMock.mockImplementation((promise: Promise<unknown>) => {
      trackedReadPromises.push(promise);
    });
    attachDatabasePoolMock.mockImplementation((pool: {
      on?: (event: "release", listener: () => void) => void;
    }) => {
      pool.on?.("release", poolReleaseMock);
    });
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
          idle_timeout: 5,
          connect_timeout: 10,
          max_lifetime: 60 * 30,
          max_pipeline: 1,
        },
      ],
      [
        "postgres://localhost/isjobs_test",
        {
          max: 2,
          prepare: false,
          idle_timeout: 5,
          connect_timeout: 5,
          max_lifetime: 60 * 30,
          max_pipeline: 0,
        },
      ],
    ]);
    for (const call of postgresMock.mock.calls) {
      expect(call[1]).not.toHaveProperty("connection");
    }
    expect(attachDatabasePoolMock).toHaveBeenCalledOnce();
    expect(attachDatabasePoolMock).toHaveBeenCalledWith({
      options: { idleTimeoutMillis: 5_000 },
      on: expect.any(Function),
    });
    expect(waitUntilMock).toHaveBeenCalledOnce();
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
    await expect(trackedReadPromises[0]).resolves.toBeUndefined();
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

  it("does not recover a connection failure after the application deadline", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const staleQuery = deferred<string[]>();
    const connectionError = Object.assign(new Error("connection reset"), {
      code: "ECONNRESET",
    });
    const queryFactory = vi.fn(() => staleQuery.promise);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const result = executeQueryWithDeadline("public.test-read", queryFactory, 25);
    const rejection = expect(result).rejects.toMatchObject({
      operation: "public.test-read",
      timeoutMs: 25,
      source: "application",
    });
    await vi.advanceTimersByTimeAsync(25);
    await rejection;

    staleQuery.reject(connectionError);
    await vi.advanceTimersByTimeAsync(0);

    expect(queryFactory).toHaveBeenCalledOnce();
    expect(postgresMock).toHaveBeenCalledOnce();
    expect(stale.end).toHaveBeenCalledOnce();
    expect(poolReleaseMock).not.toHaveBeenCalled();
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
    expect(poolReleaseMock).toHaveBeenCalledOnce();
    expect(waitUntilMock).toHaveBeenCalledOnce();
    await expect(trackedReadPromises[0]).resolves.toBeUndefined();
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

  it("replaces a read generation that was idle across a suspended timer", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const firstFactory = vi.fn(async () => ["first"]);
    const secondFactory = vi.fn(async () => ["second"]);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await executeQueryWithDeadline("public.first", firstFactory);
    await vi.advanceTimersByTimeAsync(5_000);
    await executeQueryWithDeadline("public.second", secondFactory);

    expect(firstFactory).toHaveBeenCalledOnce();
    expect(secondFactory).toHaveBeenCalledOnce();
    expect(firstFactory).toHaveBeenCalledWith(stale);
    expect(secondFactory).toHaveBeenCalledWith(fresh);
    expect(stale).not.toHaveBeenCalled();
    expect(fresh).not.toHaveBeenCalled();
    expect(stale.end).toHaveBeenCalledOnce();
    expect(stale.end).toHaveBeenCalledWith({ timeout: 0 });
    expect(postgresMock).toHaveBeenCalledTimes(2);
  });

  it("retries a read once on a fresh generation after a connection error", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const connectionError = Object.assign(new Error("connection reset"), {
      code: "ECONNRESET",
    });
    const queryFactory = vi.fn((sql: unknown) => (
      sql === stale ? Promise.reject(connectionError) : Promise.resolve(["fresh"])
    ));
    const telemetry = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).resolves.toEqual(["fresh"]);

    expect(queryFactory).toHaveBeenCalledTimes(2);
    expect(queryFactory).toHaveBeenNthCalledWith(1, stale);
    expect(queryFactory).toHaveBeenNthCalledWith(2, fresh);
    await vi.waitFor(() => expect(stale.end).toHaveBeenCalledOnce());
    expect(stale.end).toHaveBeenCalledWith({ timeout: 0 });
    expect(fresh.end).not.toHaveBeenCalled();
    expect(poolReleaseMock).toHaveBeenCalledOnce();
    expect(telemetry).toHaveBeenCalledWith(
      "Retrying read after database connection failure",
      {
        operation: "public.test-read",
        attempt: 2,
        reason: "ECONNRESET",
      },
    );
    expect(postgresMock).toHaveBeenCalledTimes(2);
  });

  it("gives the recovery attempt a full connection window", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const connectionError = Object.assign(new Error("connect timeout"), {
      code: "CONNECT_TIMEOUT",
    });
    const queryFactory = vi.fn((sql: unknown) => new Promise<string[]>((resolve, reject) => {
      if (sql === stale) {
        setTimeout(() => reject(connectionError), 5_000);
        return;
      }
      setTimeout(() => resolve(["fresh"]), 5_000);
    }));
    const timeoutTelemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const result = executeQueryWithDeadline("public.test-read", queryFactory);
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(result).resolves.toEqual(["fresh"]);
    expect(queryFactory).toHaveBeenCalledTimes(2);
    expect(timeoutTelemetry).not.toHaveBeenCalled();
    expect(poolReleaseMock).toHaveBeenCalledOnce();
  });

  it("preserves retry eligibility across suspended wall-clock time", async () => {
    vi.useFakeTimers();
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const staleRead = deferred<string[]>();
    const connectionError = Object.assign(new Error("connect timeout"), {
      code: "CONNECT_TIMEOUT",
    });
    const queryFactory = vi.fn((sql: unknown) => (
      sql === stale ? staleRead.promise : Promise.resolve(["fresh"])
    ));
    const timeoutTelemetry = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const startedAt = Date.now();
    const result = executeQueryWithDeadline("public.test-read", queryFactory);
    vi.setSystemTime(startedAt + 60_000);
    staleRead.reject(connectionError);
    await vi.advanceTimersByTimeAsync(0);

    await expect(result).resolves.toEqual(["fresh"]);
    expect(queryFactory).toHaveBeenCalledTimes(2);
    expect(timeoutTelemetry).not.toHaveBeenCalled();
    expect(poolReleaseMock).toHaveBeenCalledOnce();
  });

  it("does not retry a second connection failure", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const firstError = Object.assign(new Error("connection reset"), {
      code: "ECONNRESET",
    });
    const secondError = Object.assign(new Error("connect timeout"), {
      code: "CONNECT_TIMEOUT",
    });
    const queryFactory = vi.fn()
      .mockRejectedValueOnce(firstError)
      .mockRejectedValueOnce(secondError);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).rejects.toBe(secondError);

    expect(queryFactory).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      expect(stale.end).toHaveBeenCalledOnce();
      expect(fresh.end).toHaveBeenCalledOnce();
    });
    expect(postgresMock).toHaveBeenCalledTimes(2);
  });

  it("shares one recovery generation across concurrent connection failures", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const stale = makeSql();
    const fresh = makeSql();
    postgresMock
      .mockReturnValueOnce(stale)
      .mockReturnValueOnce(fresh);
    const firstStaleRead = deferred<string[]>();
    const secondStaleRead = deferred<string[]>();
    const connectionError = Object.assign(new Error("connection reset"), {
      code: "ECONNRESET",
    });
    const firstFactory = vi.fn((sql: unknown) => (
      sql === stale ? firstStaleRead.promise : Promise.resolve(["first"])
    ));
    const secondFactory = vi.fn((sql: unknown) => (
      sql === stale ? secondStaleRead.promise : Promise.resolve(["second"])
    ));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    const first = executeQueryWithDeadline("public.first", firstFactory);
    const second = executeQueryWithDeadline("public.second", secondFactory);
    firstStaleRead.reject(connectionError);
    secondStaleRead.reject(connectionError);

    await expect(Promise.all([first, second])).resolves.toEqual([
      ["first"],
      ["second"],
    ]);
    expect(firstFactory).toHaveBeenNthCalledWith(2, fresh);
    expect(secondFactory).toHaveBeenNthCalledWith(2, fresh);
    expect(postgresMock).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(stale.end).toHaveBeenCalledOnce());
    expect(fresh.end).not.toHaveBeenCalled();
  });

  it("does not recycle or retry after a non-connection error", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/isjobs_test");
    const sql = makeSql();
    postgresMock.mockReturnValue(sql);
    const queryError = Object.assign(new Error("invalid input"), {
      code: "22P02",
    });
    const queryFactory = vi.fn(() => Promise.reject(queryError));
    const { executeQueryWithDeadline } = await import("@/lib/db/client");

    await expect(
      executeQueryWithDeadline("public.test-read", queryFactory),
    ).rejects.toBe(queryError);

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
    expect(postgresMock.mock.calls[0]?.[1]).toMatchObject({
      connect_timeout: 10,
    });
    expect(attachDatabasePoolMock).not.toHaveBeenCalled();
    expect(waitUntilMock).not.toHaveBeenCalled();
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
        ? Promise.resolve([{ set_config: "12000" }])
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
      timeoutMs: 12_000,
      source: "database",
    });

    expect(sql.end).toHaveBeenCalledOnce();
    expect(telemetry).toHaveBeenCalledWith("Database query deadline exceeded", {
      operation: "moderation.update-job",
      timeoutMs: 12_000,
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

import postgres from "postgres";

type PostgresOptionsWithPipeline = postgres.Options<
  Record<string, postgres.PostgresType>
> & {
  // Postgres.js 3.4.9 supports this runtime option but omits it from Options.
  max_pipeline: number;
};

type DatabaseClientState = {
  sql: postgres.Sql;
  activeReads: number;
  lastSuccessfulReadAt: number;
  livenessCheck?: Promise<void>;
  resolveReadsDrained?: () => void;
  retirement?: Promise<void>;
  retired: boolean;
};

let readClientState: DatabaseClientState | undefined;
let directSql: postgres.Sql | undefined;

export const databaseQueryDeadlineMs = 10_000;
export const databaseLivenessTimeoutMs = 2_000;
export const databaseLivenessIdleThresholdMs = 20_000;
const databaseReadPoolSize = 1;
const databaseDirectPoolSize = 1;
const databaseReadMaxPipeline = 0;
const databaseTransactionMaxPipeline = 1;

export class DatabaseQueryTimeoutError extends Error {
  readonly code = "DATABASE_QUERY_TIMEOUT";

  constructor(
    readonly operation: string,
    readonly timeoutMs: number,
    readonly source: "application" | "database" | "liveness" = "application",
  ) {
    super(`Database query ${operation} exceeded its ${timeoutMs}ms deadline`);
    this.name = "DatabaseQueryTimeoutError";
  }
}

/**
 * Execute one read-only database operation. The factory must not mutate data:
 * it may be moved to a fresh client only when a stale-client preflight fails,
 * and it is never invoked again after the primary read has started.
 */
export async function executeQueryWithDeadline<TResult>(
  operation: string,
  queryFactory: (sql: postgres.Sql) => PromiseLike<TResult>,
  timeoutMs = databaseQueryDeadlineMs,
): Promise<TResult> {
  const startedAt = Date.now();
  let deadlineExpired = false;
  let primaryReadState: DatabaseClientState | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      deadlineExpired = true;
      reportQueryTimeout({
        operation,
        timeoutMs,
        elapsedMs: Date.now() - startedAt,
        source: "application",
      });
      if (primaryReadState) {
        // This generation is exclusively read-only. Detach it synchronously so
        // later requests cannot queue behind a frozen socket. Its connection is
        // closed only after reads already assigned to it settle, so one expired
        // caller cannot destroy unrelated concurrent reads.
        void retireReadClient(primaryReadState);
      }
      reject(new DatabaseQueryTimeoutError(operation, timeoutMs));
    }, timeoutMs);
  });
  const read = executeReadQuery(
    operation,
    queryFactory,
    timeoutMs,
    startedAt,
    () => deadlineExpired,
    (state) => {
      primaryReadState = state;
    },
  );

  try {
    return await Promise.race([read, deadline]);
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function shouldUseSampleData(): boolean {
  if (hasDatabaseUrl()) {
    return false;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }
  return true;
}

export function getSql(): postgres.Sql {
  if (!directSql) {
    directSql = createDatabaseClient(
      databaseDirectPoolSize,
      databaseTransactionMaxPipeline,
    );
  }
  return directSql;
}

/**
 * Run one transaction on a new max-one client. The connection is never reused
 * across a Vercel freeze/thaw boundary, and it is closed only after Postgres.js
 * has resolved the transaction (including rollback on failure).
 */
export async function withFreshTransaction<TResult>(
  operation: string,
  transactionFactory: (
    transaction: postgres.TransactionSql,
  ) => Promise<TResult>,
  statementTimeoutMs = databaseQueryDeadlineMs,
): Promise<TResult> {
  const startedAt = Date.now();
  const sql = createDatabaseClient(1, databaseTransactionMaxPipeline);
  try {
    return await sql.begin(async (transaction) => {
      // Supavisor transaction mode must not receive session-level connection
      // settings. set_config(..., true) scopes this timeout to this transaction.
      await transaction`
        select set_config(
          'statement_timeout',
          ${String(Math.max(1, Math.floor(statementTimeoutMs)))},
          true
        )
      `;
      return transactionFactory(transaction);
    }) as TResult;
  } catch (error) {
    if (!hasSqlState(error, "57014")) {
      throw error;
    }
    reportQueryTimeout({
      operation,
      timeoutMs: statementTimeoutMs,
      elapsedMs: Date.now() - startedAt,
      source: "database",
      sqlState: "57014",
    });
    throw new DatabaseQueryTimeoutError(
      operation,
      statementTimeoutMs,
      "database",
    );
  } finally {
    try {
      await sql.end({ timeout: 0 });
    } catch (error) {
      console.error("Unable to close one-shot database client", {
        operation,
        reason: errorCode(error) ?? "connection_error",
      });
    }
  }
}

function createDatabaseClient(max: number, maxPipeline: number): postgres.Sql {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for database mutations");
  }
  const options: PostgresOptionsWithPipeline = {
    // Keep persistent pools bounded so concurrent Vercel instances cooperate
    // with Supabase's transaction pooler.
    max,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 5,
    max_lifetime: 60 * 30,
    // Postgres.js 3.4.9 requires at least one pipeline slot for sql.begin().
    // Read-only clients keep zero followers; transaction-capable clients use
    // the minimum compatible value.
    max_pipeline: maxPipeline,
    // Do not set statement_timeout as a connection parameter here. Supavisor
    // transaction mode cannot safely provide session-level settings. One-shot
    // transactions use SET LOCAL semantics above; other callers still require
    // a role- or database-level timeout.
  };
  return postgres(process.env.DATABASE_URL, options);
}

function getOrCreateReadClientState(): DatabaseClientState {
  if (!readClientState) {
    readClientState = {
      sql: createDatabaseClient(
        databaseReadPoolSize,
        databaseReadMaxPipeline,
      ),
      activeReads: 0,
      // A new Postgres.js client has no frozen sockets to validate. Its first
      // wrapped read can connect normally without a redundant preflight.
      lastSuccessfulReadAt: Date.now(),
      retired: false,
    };
  }
  return readClientState;
}

async function executeReadQuery<TResult>(
  operation: string,
  queryFactory: (sql: postgres.Sql) => PromiseLike<TResult>,
  timeoutMs: number,
  startedAt: number,
  deadlineExpired: () => boolean,
  onPrimaryReadStart: (state: DatabaseClientState) => void,
): Promise<TResult> {
  let state = getOrCreateReadClientState();

  try {
    await ensureDatabaseLiveness(state, operation);
  } catch (error) {
    if (!state.retired) {
      throw error;
    }
    if (deadlineExpired()) {
      throw new DatabaseQueryTimeoutError(operation, timeoutMs);
    }
    // The factory has not run, so this is safe for an explicitly read-only
    // operation. All waiters converge on the same replacement generation.
    state = getOrCreateReadClientState();
  }

  if (deadlineExpired()) {
    // The caller deadline never closes the pool and must not start a query
    // after timing out while a liveness check was still in flight.
    throw new DatabaseQueryTimeoutError(operation, timeoutMs);
  }

  if (state.retired) {
    state = getOrCreateReadClientState();
  }
  state.activeReads += 1;
  onPrimaryReadStart(state);

  let query: PromiseLike<TResult>;
  try {
    // Invoked exactly once. Errors after this point never replay the read.
    query = queryFactory(state.sql);
  } catch (error) {
    releaseReadClient(state);
    throw error;
  }

  return await Promise.resolve(query)
    .then((result) => {
      state.lastSuccessfulReadAt = Date.now();
      return result;
    })
    .catch((error: unknown) => {
      if (!hasSqlState(error, "57014")) {
        throw error;
      }

      reportQueryTimeout({
        operation,
        timeoutMs,
        elapsedMs: Date.now() - startedAt,
        source: "database",
        sqlState: "57014",
      });
      throw new DatabaseQueryTimeoutError(operation, timeoutMs, "database");
    })
    .finally(() => {
      // Keep the generation busy until the underlying query actually settles,
      // even when the application deadline has already returned to the caller.
      releaseReadClient(state);
    });
}

function releaseReadClient(state: DatabaseClientState): void {
  state.activeReads = Math.max(0, state.activeReads - 1);
  if (state.activeReads !== 0) {
    return;
  }

  const resolveReadsDrained = state.resolveReadsDrained;
  state.resolveReadsDrained = undefined;
  resolveReadsDrained?.();
}

async function ensureDatabaseLiveness(
  state: DatabaseClientState,
  operation: string,
): Promise<void> {
  if (state.retired) {
    throw new DatabaseQueryTimeoutError(
      operation,
      databaseLivenessTimeoutMs,
      "liveness",
    );
  }
  if (state.livenessCheck) {
    return state.livenessCheck;
  }
  if (
    state.activeReads > 0
    || Date.now() - state.lastSuccessfulReadAt < databaseLivenessIdleThresholdMs
  ) {
    return;
  }

  const livenessCheck = runDatabaseLivenessCheck(state, operation);
  state.livenessCheck = livenessCheck;
  try {
    await livenessCheck;
  } finally {
    if (state.livenessCheck === livenessCheck) {
      state.livenessCheck = undefined;
    }
  }
}

async function runDatabaseLivenessCheck(
  state: DatabaseClientState,
  operation: string,
): Promise<void> {
  const startedAt = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      reject(
        new DatabaseQueryTimeoutError(
          operation,
          databaseLivenessTimeoutMs,
          "liveness",
        ),
      );
    }, databaseLivenessTimeoutMs);
  });

  try {
    await Promise.race([
      Promise.all(
        Array.from(
          { length: databaseReadPoolSize },
          () => Promise.resolve(state.sql`select 1 as alive`),
        ),
      ),
      deadline,
    ]);
  } catch (error) {
    console.error("Database client liveness check failed", {
      operation,
      timeoutMs: databaseLivenessTimeoutMs,
      elapsedMs: Date.now() - startedAt,
      reason: error instanceof DatabaseQueryTimeoutError
        ? "timeout"
        : errorCode(error) ?? "connection_error",
    });
    await retireReadClient(state);
    throw error;
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

async function retireReadClient(state: DatabaseClientState): Promise<void> {
  if (!state.retired) {
    state.retired = true;
    if (readClientState === state) {
      readClientState = undefined;
    }
    state.retirement = closeReadClientWhenDrained(state);
  }

  await state.retirement;
}

async function closeReadClientWhenDrained(
  state: DatabaseClientState,
): Promise<void> {
  if (state.activeReads > 0) {
    await new Promise<void>((resolve) => {
      state.resolveReadsDrained = resolve;
    });
  }

  try {
    await state.sql.end({ timeout: 0 });
  } catch (error) {
    console.error("Unable to recycle database client", {
      reason: errorCode(error) ?? "connection_error",
    });
  }
}

function hasSqlState(error: unknown, sqlState: string): boolean {
  return errorCode(error) === sqlState;
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error !== "object"
    || error === null
    || !("code" in error)
    || typeof error.code !== "string"
  ) {
    return undefined;
  }
  return error.code;
}

function reportQueryTimeout({
  operation,
  timeoutMs,
  elapsedMs,
  source,
  sqlState,
}: {
  operation: string;
  timeoutMs: number;
  elapsedMs: number;
  source: "application" | "database";
  sqlState?: string;
}): void {
  console.error("Database query deadline exceeded", {
    operation,
    timeoutMs,
    elapsedMs,
    source,
    ...(sqlState ? { sqlState } : {}),
  });
}

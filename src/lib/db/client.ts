import { attachDatabasePool, waitUntil } from "@vercel/functions";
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
  idleSince?: number;
  notifyPoolReleased?: () => void;
  resolveReadsDrained?: () => void;
  retirement?: Promise<void>;
  retired: boolean;
};

let readClientState: DatabaseClientState | undefined;
let directSql: postgres.Sql | undefined;

export const databaseQueryDeadlineMs = 12_000;
const databaseReadPoolSize = 2;
const databaseDirectPoolSize = 1;
const databaseReadMaxPipeline = 0;
const databaseTransactionMaxPipeline = 1;
const databaseClientIdleTimeoutSeconds = 5;
const databaseReadConnectTimeoutSeconds = 5;
const databaseDirectConnectTimeoutSeconds = 10;
const databaseReadMaxIdleMs = databaseClientIdleTimeoutSeconds * 1_000;
const databaseReadMaxAttempts = 2;

export class DatabaseQueryTimeoutError extends Error {
  readonly code = "DATABASE_QUERY_TIMEOUT";

  constructor(
    readonly operation: string,
    readonly timeoutMs: number,
    readonly source: "application" | "database" = "application",
  ) {
    super(`Database query ${operation} exceeded its ${timeoutMs}ms deadline`);
    this.name = "DatabaseQueryTimeoutError";
  }
}

/**
 * Execute one read-only database operation. The factory must not mutate data,
 * because it may be invoked once more on a fresh client after a connection
 * failure. SQL statement failures and application deadlines are never replayed.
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
  const outcome = Promise.race([read, deadline]);
  // Next may run stale cache revalidation after the response has been sent.
  // Register the database work explicitly so Fluid Compute does not suspend
  // the function while connection and deadline timers are still in flight.
  waitUntil(outcome.then(
    () => undefined,
    () => undefined,
  ));

  try {
    return await outcome;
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
      databaseDirectConnectTimeoutSeconds,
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
  const sql = createDatabaseClient(
    1,
    databaseTransactionMaxPipeline,
    databaseDirectConnectTimeoutSeconds,
  );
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

function createDatabaseClient(
  max: number,
  maxPipeline: number,
  connectTimeoutSeconds: number,
): postgres.Sql {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for database mutations");
  }
  const options: PostgresOptionsWithPipeline = {
    // Keep persistent pools bounded so concurrent Vercel instances cooperate
    // with Supabase's transaction pooler.
    max,
    prepare: false,
    idle_timeout: databaseClientIdleTimeoutSeconds,
    connect_timeout: connectTimeoutSeconds,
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
  const existingState = readClientState;
  if (
    existingState
    && existingState.activeReads === 0
    && existingState.idleSince !== undefined
    && Date.now() - existingState.idleSince >= databaseReadMaxIdleMs
  ) {
    // Fluid Compute can suspend an instance while JavaScript timers are
    // paused. Check wall-clock idle time after resume so a socket that should
    // have expired is never the first one reused by the next request.
    void retireReadClient(existingState);
  }

  if (!readClientState) {
    const state: DatabaseClientState = {
      sql: createDatabaseClient(
        databaseReadPoolSize,
        databaseReadMaxPipeline,
        databaseReadConnectTimeoutSeconds,
      ),
      activeReads: 0,
      retired: false,
    };
    readClientState = state;
    attachReadClientLifecycle(state);
  }
  return readClientState;
}

function attachReadClientLifecycle(state: DatabaseClientState): void {
  attachDatabasePool({
    options: {
      idleTimeoutMillis: databaseReadMaxIdleMs,
    },
    on: (
      _event: "release",
      listener: (...args: unknown[]) => void,
    ) => {
      state.notifyPoolReleased = () => listener();
    },
  });
}

async function executeReadQuery<TResult>(
  operation: string,
  queryFactory: (sql: postgres.Sql) => PromiseLike<TResult>,
  timeoutMs: number,
  startedAt: number,
  isDeadlineExpired: () => boolean,
  onPrimaryReadStart: (state: DatabaseClientState) => void,
): Promise<TResult> {
  for (let attempt = 1; attempt <= databaseReadMaxAttempts; attempt += 1) {
    const state = getOrCreateReadClientState();
    state.activeReads += 1;
    state.idleSince = undefined;
    onPrimaryReadStart(state);

    try {
      return await Promise.resolve(queryFactory(state.sql));
    } catch (error) {
      if (hasSqlState(error, "57014")) {
        reportQueryTimeout({
          operation,
          timeoutMs,
          elapsedMs: Date.now() - startedAt,
          source: "database",
          sqlState: "57014",
        });
        throw new DatabaseQueryTimeoutError(operation, timeoutMs, "database");
      }

      if (!isConnectionError(error)) {
        throw error;
      }

      void retireReadClient(state);
      const canRetry = attempt < databaseReadMaxAttempts
        && !isDeadlineExpired();
      if (!canRetry) {
        throw error;
      }

      console.warn("Retrying read after database connection failure", {
        operation,
        attempt: attempt + 1,
        reason: errorCode(error) ?? "connection_error",
      });
    } finally {
      // Keep the generation busy until the underlying query actually settles,
      // even when the application deadline has already returned to the caller.
      releaseReadClient(state);
    }
  }

  throw new Error("Database read attempts exhausted");
}

const databaseConnectionErrorCodes = new Set([
  "CONNECT_TIMEOUT",
  "CONNECTION_DESTROYED",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
]);

function isConnectionError(error: unknown): boolean {
  const code = errorCode(error);
  return Boolean(
    code
    && (code.startsWith("08") || databaseConnectionErrorCodes.has(code)),
  );
}

function releaseReadClient(state: DatabaseClientState): void {
  state.activeReads = Math.max(0, state.activeReads - 1);
  if (state.activeReads !== 0) {
    return;
  }

  state.idleSince = Date.now();
  if (!state.retired) {
    // Keep the Fluid Compute instance alive until Postgres.js has had enough
    // active time to close idle sockets. Its own timer otherwise pauses while
    // the instance is suspended, leaving a phantom connection on resume.
    state.notifyPoolReleased?.();
  }

  const resolveReadsDrained = state.resolveReadsDrained;
  state.resolveReadsDrained = undefined;
  resolveReadsDrained?.();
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

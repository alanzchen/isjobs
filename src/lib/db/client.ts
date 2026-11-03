import postgres from "postgres";

import {
  databaseConnectionString,
  databaseRequestContext,
  type DatabaseRequestContext,
} from "@/lib/cloudflare";

type PostgresOptionsWithPipeline = postgres.Options<
  Record<string, postgres.PostgresType>
> & {
  // Postgres.js 3.4.9 supports this runtime option but omits it from Options.
  max_pipeline: number;
};

type ReadPool = {
  sql: postgres.Sql;
  active: number;
  retired: boolean;
  closing?: Promise<void>;
};
type ClientPools = {
  direct?: postgres.Sql;
  read?: ReadPool;
  retired: Set<ReadPool>;
};

// Worker sockets belong to one request. Node can safely share bounded pools
// across requests; idle_timeout releases unused sockets during dev/builds.
const requestClients = new WeakMap<DatabaseRequestContext, ClientPools>();
const nodeClients = new Map<string, ClientPools>();

export const databaseQueryDeadlineMs = 12_000;
const databaseReadPoolSize = 2;
const databaseDirectPoolSize = 1;
const databaseReadMaxPipeline = 0;
const databaseTransactionMaxPipeline = 1;
const databaseClientIdleTimeoutSeconds = 5;
const databaseReadConnectTimeoutSeconds = 5;
const databaseDirectConnectTimeoutSeconds = 10;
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
      reject(new DatabaseQueryTimeoutError(operation, timeoutMs));
    }, timeoutMs);
  });
  const read = executeReadQuery(
    operation,
    queryFactory,
    timeoutMs,
    startedAt,
    () => deadlineExpired,
  );
  const outcome = Promise.race([read, deadline]);
  // Keep the actual operation alive even if the caller's deadline expires.
  // Unlike next/after, this works in cached loaders and background refreshes.
  // In Node the socket itself keeps pending work alive, without a Next scope.
  databaseRequestContext()?.waitUntil(read.then(() => undefined, () => undefined));

  try {
    return await outcome;
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
}

export function hasDatabaseUrl(): boolean {
  return Boolean(databaseConnectionString());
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
  // Reuse within this request to stay within Workers' open-connection limit.
  // Hyperdrive provides pooling across requests outside the Worker.
  const pools = getClientPools();
  return pools.direct ??= createDatabaseClient(
    databaseDirectPoolSize,
    databaseTransactionMaxPipeline,
    databaseDirectConnectTimeoutSeconds,
  );
}

/** Close shared Node pools when a script/test server shuts down. */
export async function closeNodeDatabasePools(): Promise<void> {
  const pools = [...nodeClients.values()];
  nodeClients.clear();
  await Promise.all(pools.map(closeClientPools));
}

function getClientPools(): ClientPools {
  const context = databaseRequestContext();
  const connectionString = databaseConnectionString();
  if (!connectionString) throw new Error("DATABASE_URL is required for database operations");
  const existing = context ? requestClients.get(context) : nodeClients.get(connectionString);
  if (existing) return existing;
  const pools: ClientPools = { retired: new Set() };
  if (context) {
    if (!context.onRequestCleanup) {
      throw new Error("Cloudflare database access requires the application request cleanup context");
    }
    context.onRequestCleanup(async () => {
      requestClients.delete(context);
      await closeClientPools(pools);
    });
    requestClients.set(context, pools);
  } else {
    nodeClients.set(connectionString, pools);
  }
  return pools;
}

async function closeClientPools(pools: ClientPools): Promise<void> {
  await Promise.all([
    ...(pools.direct ? [closeDatabaseClient(pools.direct)] : []),
    ...[...(pools.read ? [pools.read] : []), ...pools.retired].map(closeReadPool),
  ]);
}

function acquireReadPool(pools: ClientPools): ReadPool {
  const pool = pools.read ??= {
    sql: createDatabaseClient(
      databaseReadPoolSize,
      databaseReadMaxPipeline,
      databaseReadConnectTimeoutSeconds,
    ),
    active: 0,
    retired: false,
  };
  pool.active += 1;
  return pool;
}

function retireReadPool(pools: ClientPools, pool: ReadPool): void {
  if (pools.read === pool) pools.read = undefined;
  pool.retired = true;
  pools.retired.add(pool);
}

async function releaseReadPool(pools: ClientPools, pool: ReadPool): Promise<void> {
  pool.active -= 1;
  if (pool.retired && pool.active === 0) {
    await closeReadPool(pool);
    pools.retired.delete(pool);
  }
}

function closeReadPool(pool: ReadPool): Promise<void> {
  return pool.closing ??= closeDatabaseClient(pool.sql);
}

/**
 * Run one transaction on a new max-one client. The connection is never reused
 * across requests, and it is closed only after Postgres.js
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
  const connectionString = databaseConnectionString();
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for database mutations");
  }
  const options: PostgresOptionsWithPipeline = {
    // Bound connections per pool; Hyperdrive handles pooling across requests.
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
  return postgres(connectionString, options);
}

async function executeReadQuery<TResult>(
  operation: string,
  queryFactory: (sql: postgres.Sql) => PromiseLike<TResult>,
  timeoutMs: number,
  startedAt: number,
  isDeadlineExpired: () => boolean,
): Promise<TResult> {
  const pools = getClientPools();
  for (let attempt = 1; attempt <= databaseReadMaxAttempts; attempt += 1) {
    const pool = acquireReadPool(pools);

    try {
      return await Promise.resolve(queryFactory(pool.sql));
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

      // A replacement pool is safe for retries/new reads. Other reads already
      // using this pool must settle before its sockets are closed.
      retireReadPool(pools, pool);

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
      await releaseReadPool(pools, pool);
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

async function closeDatabaseClient(sql: postgres.Sql): Promise<void> {
  try {
    await sql.end({ timeout: 0 });
  } catch (error) {
    console.error("Unable to close database client", {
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

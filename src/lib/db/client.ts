import postgres from "postgres";

let client: postgres.Sql | undefined;

export const databaseQueryDeadlineMs = 10_000;

type CancellableQuery<TResult> = PromiseLike<TResult> & {
  cancel(): void;
};

export class DatabaseQueryTimeoutError extends Error {
  readonly code = "DATABASE_QUERY_TIMEOUT";

  constructor(
    readonly operation: string,
    readonly timeoutMs: number,
  ) {
    super(`Database query ${operation} exceeded its ${timeoutMs}ms deadline`);
    this.name = "DatabaseQueryTimeoutError";
  }
}

export async function executeQueryWithDeadline<TResult>(
  operation: string,
  query: CancellableQuery<TResult>,
  timeoutMs = databaseQueryDeadlineMs,
): Promise<TResult> {
  const startedAt = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      const error = new DatabaseQueryTimeoutError(operation, timeoutMs);
      console.error("Database query deadline exceeded", {
        operation,
        timeoutMs,
        elapsedMs: Date.now() - startedAt,
      });

      // Settle the deadline first so callers consistently receive the safe,
      // operation-scoped error even when cancel() immediately rejects a query
      // that is still waiting for a pool slot.
      reject(error);
      try {
        const cancellation = query.cancel() as unknown;
        if (cancellation && typeof (cancellation as PromiseLike<void>).then === "function") {
          void Promise.resolve(cancellation).catch(() => undefined);
        }
      } catch {
        // Cancellation is best-effort. The deadline still releases the caller
        // if the driver cannot cancel an in-flight connection.
      }
    }, timeoutMs);
  });

  try {
    return await Promise.race([query, deadline]);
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
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for database mutations");
  }
  client ??= postgres(process.env.DATABASE_URL, {
    // Vercel runtimes can serve concurrent requests from one process. Keep the
    // pool bounded, then retire idle clients promptly so instances cooperate
    // with Supabase's transaction pooler without serializing every query.
    max: 2,
    prepare: false,
    idle_timeout: 20,
    // Connection startup must fail before the whole-query deadline so a
    // cancellation cannot race a connection's initial query into a lost slot.
    connect_timeout: 5,
    max_lifetime: 60 * 30,
  });
  return client;
}

import { getCloudflareContext } from "@opennextjs/cloudflare";

type DatabaseBindings = { HYPERDRIVE?: { connectionString: string } };

export type DatabaseRequestContext = {
  waitUntil(task: Promise<unknown>): void;
  onRequestCleanup?: (task: () => Promise<void>) => void;
};

export function databaseConnectionString(): string | undefined {
  // `next dev`, builds, and maintenance scripts use the local environment.
  // Workers may instead use a Hyperdrive binding backed by Supabase Postgres.
  const context = databaseCloudflareContext();
  const hyperdrive = (context?.env as DatabaseBindings | undefined)?.HYPERDRIVE;
  if (hyperdrive) return hyperdrive.connectionString;
  return process.env.DATABASE_URL;
}

/** The execution context is unique to one Worker request. Never key sockets by env. */
export function databaseRequestContext(): DatabaseRequestContext | undefined {
  return databaseCloudflareContext()?.ctx;
}

function databaseCloudflareContext() {
  try {
    return getCloudflareContext();
  } catch {
    // global_navigator is enabled by our compatibility date. Never let a lost
    // Worker async context accidentally select a process-wide Node pool.
    if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
      throw new Error("Cloudflare database access requires an active request context");
    }
    return undefined;
  }
}

import { getCloudflareContext } from "@opennextjs/cloudflare";

type DatabaseBindings = { HYPERDRIVE?: { connectionString: string } };

export function databaseConnectionString(): string | undefined {
  // `next dev`, builds, and maintenance scripts use the local environment.
  // Workers may instead use a Hyperdrive binding backed by Supabase Postgres.
  try {
    const { env } = getCloudflareContext();
    const hyperdrive = (env as DatabaseBindings).HYPERDRIVE;
    if (hyperdrive) return hyperdrive.connectionString;
  } catch {
    // No Cloudflare request context outside workerd.
  }
  return process.env.DATABASE_URL;
}

/** The execution context is unique to one Worker request. Never key sockets by env. */
export function databaseRequestContext(): object | undefined {
  try {
    return getCloudflareContext().ctx;
  } catch {
    return undefined;
  }
}

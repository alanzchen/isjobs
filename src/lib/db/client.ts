import postgres from "postgres";

let client: postgres.Sql | undefined;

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
    max: 5,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
  });
  return client;
}

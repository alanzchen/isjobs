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
    max: 5,
    prepare: false,
  });
  return client;
}

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

import { createMigrationManifest, verifyAppliedMigrations } from "./lib/migrations.mjs";

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const migrationCompatibilityFrontier = "0025";
const baselinePath = path.join(projectRoot, "src", "lib", "db", "schema.sql");
const migrationsDirectory = path.join(projectRoot, "src", "lib", "db", "migrations");
// Two changes briefly shipped with the 0020 filename. The production ledger records
// job_application_url as 0020 and the exact saved-filter SQL as 0021. Keep the original
// colliding file and the earlier reconciliation artifact public and unchanged; the
// canonical 0021 copy preserves the checksum that was actually applied.
const supersededMigrationFilenames = new Set([
  "0020_saved_job_filter_tenure_tracks.sql",
  "0021_reconcile_saved_job_filter_tenure_tracks.sql",
]);
const sources = [
  {
    filename: "0001_initial.sql",
    sql: await readFile(baselinePath, "utf8"),
  },
];

try {
  const filenames = await readdir(migrationsDirectory);
  for (const filename of filenames.filter(
    (name) => name.endsWith(".sql") && !supersededMigrationFilenames.has(name),
  )) {
    sources.push({
      filename,
      sql: await readFile(path.join(migrationsDirectory, filename), "utf8"),
    });
  }
} catch (error) {
  if (error?.code !== "ENOENT") {
    throw error;
  }
}

const manifest = createMigrationManifest(sources);
verifyAppliedMigrations(manifest, [], migrationCompatibilityFrontier);
if (process.argv.includes("--check")) {
  for (const migration of manifest) {
    console.log(`${migration.version} ${migration.name} ${migration.checksum}`);
  }
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

try {
  await sql`
    create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `;
  await sql`select pg_advisory_lock(hashtext('isjobs_schema_migrations')::bigint)`;

  const appliedRows = await sql`
    select version, checksum
    from schema_migrations
    order by version
  `;
  const pending = verifyAppliedMigrations(
    manifest,
    appliedRows.map((row) => ({ version: String(row.version), checksum: String(row.checksum) })),
    migrationCompatibilityFrontier,
  );

  for (const migration of pending) {
    await sql.begin(async (transaction) => {
      await transaction.unsafe(migration.sql);
      await transaction`
        insert into schema_migrations (version, name, checksum)
        values (${migration.version}, ${migration.name}, ${migration.checksum})
      `;
    });
    console.log(`Applied migration ${migration.version} ${migration.name}`);
  }

  if (pending.length === 0) {
    console.log("Database schema is up to date");
  }
} finally {
  try {
    await sql`select pg_advisory_unlock(hashtext('isjobs_schema_migrations')::bigint)`;
  } finally {
    await sql.end();
  }
}

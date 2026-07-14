import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  createMigrationManifest,
  migrationChecksum,
  verifyAppliedMigrations,
} from "./migrations.mjs";

describe("migration manifest", () => {
  it("replaces password accounts with one passkey credential per user", async () => {
    const migrationsDirectory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../src/lib/db/migrations",
    );
    const sql = await readFile(
      path.join(migrationsDirectory, "0004_passkey_only_authentication.sql"),
      "utf8",
    );

    expect(sql).toContain("delete from users");
    expect(sql).toContain("drop column email");
    expect(sql).toContain("drop column password_hash");
    expect(sql).toContain("create table passkey_credentials");
    expect(sql).toContain("user_id uuid not null unique references users(id) on delete cascade");
    expect(sql).toContain("create table webauthn_challenges");
    expect(sql).toContain("create index webauthn_challenges_expires_idx");
  });

  it("includes the season-scoped Airtable history migration", async () => {
    const migrationsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/lib/db/migrations");
    const sql = await readFile(path.join(migrationsDirectory, "0003_airtable_history_import.sql"), "utf8");

    expect(sql).toBe(`drop index if exists jobs_canonical_url_idx;
create index if not exists jobs_season_canonical_url_idx
  on jobs (season_id, canonical_url);
create unique index if not exists jobs_source_legacy_record_idx
  on jobs (source, legacy_record_id)
  where legacy_record_id <> '';
create unique index if not exists import_batches_source_file_idx
  on import_batches (source_name, source_file);
`);
  });

  it("sorts numbered migrations deterministically and records checksums", () => {
    const manifest = createMigrationManifest([
      { filename: "0002_hardening.sql", sql: "select 2;" },
      { filename: "0001_initial.sql", sql: "select 1;" },
    ]);

    expect(manifest.map((migration) => migration.version)).toEqual(["0001", "0002"]);
    expect(manifest[0]).toMatchObject({
      name: "initial",
      checksum: migrationChecksum("select 1;"),
    });
  });

  it("rejects duplicate migration versions", () => {
    expect(() =>
      createMigrationManifest([
        { filename: "0001_initial.sql", sql: "select 1;" },
        { filename: "0001_again.sql", sql: "select 2;" },
      ]),
    ).toThrow("Duplicate migration version 0001");
  });

  it("rejects invalid migration filenames", () => {
    expect(() => createMigrationManifest([{ filename: "schema.sql", sql: "select 1;" }])).toThrow(
      "Invalid migration filename schema.sql",
    );
  });

  it("detects changed and unknown applied migrations", () => {
    const manifest = createMigrationManifest([{ filename: "0001_initial.sql", sql: "select 1;" }]);

    expect(() =>
      verifyAppliedMigrations(manifest, [{ version: "0001", checksum: migrationChecksum("changed") }]),
    ).toThrow("Checksum mismatch for migration 0001");
    expect(() =>
      verifyAppliedMigrations(manifest, [{ version: "9999", checksum: migrationChecksum("unknown") }]),
    ).toThrow("Applied migration 9999 is not present on disk");
  });
});

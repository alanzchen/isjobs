import { describe, expect, it } from "vitest";

import {
  createMigrationManifest,
  migrationChecksum,
  verifyAppliedMigrations,
} from "./migrations.mjs";

describe("migration manifest", () => {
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

import { createHash } from "node:crypto";

const migrationFilenamePattern = /^(\d{4})_([a-z0-9][a-z0-9_-]*)\.sql$/;

export function migrationChecksum(sql) {
  return createHash("sha256").update(sql).digest("hex");
}

export function createMigrationManifest(sources) {
  const versions = new Set();
  const manifest = sources.map(({ filename, sql }) => {
    const match = migrationFilenamePattern.exec(filename);
    if (!match) {
      throw new Error(`Invalid migration filename ${filename}`);
    }
    const [, version, name] = match;
    if (versions.has(version)) {
      throw new Error(`Duplicate migration version ${version}`);
    }
    versions.add(version);
    return {
      version,
      name,
      filename,
      checksum: migrationChecksum(sql),
      sql,
    };
  });
  return manifest.sort((left, right) => left.version.localeCompare(right.version));
}

export function verifyAppliedMigrations(manifest, appliedMigrations, compatibilityFrontier) {
  const manifestByVersion = new Map(manifest.map((migration) => [migration.version, migration]));
  const latestKnownVersion = manifest.at(-1)?.version;
  if (!/^\d{4}$/.test(compatibilityFrontier) || latestKnownVersion !== compatibilityFrontier) {
    throw new Error(
      `Migration compatibility frontier ${compatibilityFrontier} does not match latest migration ${latestKnownVersion ?? "none"}`,
    );
  }
  const appliedVersions = new Set();
  const futureAppliedVersions = [];

  for (const applied of appliedMigrations) {
    if (!/^\d{4}$/.test(applied.version)) {
      throw new Error(`Applied migration version ${applied.version} is invalid`);
    }
    const migration = manifestByVersion.get(applied.version);
    if (!migration) {
      if (applied.version > compatibilityFrontier) {
        futureAppliedVersions.push(applied.version);
        continue;
      }
      throw new Error(`Applied migration ${applied.version} is not present on disk`);
    }
    if (migration.checksum !== applied.checksum) {
      throw new Error(`Checksum mismatch for migration ${applied.version}`);
    }
    appliedVersions.add(applied.version);
  }

  let firstMissingVersion;
  for (const migration of manifest) {
    if (!appliedVersions.has(migration.version)) {
      firstMissingVersion ??= migration.version;
    } else if (firstMissingVersion) {
      throw new Error(
        `Applied migration ${migration.version} appears after missing migration ${firstMissingVersion}`,
      );
    }
  }
  if (firstMissingVersion && futureAppliedVersions.length > 0) {
    throw new Error(
      `Applied future migration ${futureAppliedVersions[0]} appears before pending migration ${firstMissingVersion}`,
    );
  }

  return manifest.filter((migration) => !appliedVersions.has(migration.version));
}

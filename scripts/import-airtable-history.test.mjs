import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  loadHistoryImportPlan,
  parseHistoryImportArgs,
  runHistoryImportCli,
} from "./import-airtable-history.mjs";

const rawRow = (recordId, fields = {}) => ({
  createdTime: "2024-02-03T04:05:06.000Z",
  deadline: "2024-12-01",
  position: "Assistant Professor",
  recordId,
  region: "North America",
  school: "",
  schoolDepartment: "School of Business",
  startDate: "",
  tenureTrack: "Tenure-track",
  type: ["Assistant Professor"],
  university: "Example University",
  url: "https://jobs.example.edu/opening",
  ...fields,
});

const archiveSources = {
  "2022": { label: "2022-23", sourceId: "shrpQ0sicX994ayCb", count: 43 },
  "2023": { label: "2023-24", sourceId: "shrYn086xzhZwpFlm", count: 620 },
  "2024": { label: "2024-25", sourceId: "shrlqLhTiOYy9BUTF", count: 612 },
  "2025": { label: "2025-26", sourceId: "shrqLLVxUzDjYRjlT", count: 583 },
};

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const temporaryDirectories = [];

const writeArchive = async () => {
  const directory = await mkdtemp(join(tmpdir(), "isjobs-history-import-"));
  temporaryDirectories.push(directory);
  const entries = [];
  for (const [slug, source] of Object.entries(archiveSources)) {
    const snapshot = {
      slug,
      label: source.label,
      sourceId: source.sourceId,
      rows: Array.from({ length: source.count }, (_, index) => rawRow(`rec${slug}-${index}`, {
        university: slug === "2022" ? "" : `University ${slug}-${index}`,
        school: slug === "2022" ? `University ${slug}-${index}` : "",
        position: `Position ${slug}-${index}`,
        type: ["Other"],
        url: `https://jobs.example.edu/${slug}/${index}`,
      })),
    };
    const contents = `${canonicalJson(snapshot)}\n`;
    const filename = `${slug}.json`;
    await writeFile(join(directory, filename), contents);
    entries.push({ slug, filename, sha256: sha256(contents), count: source.count, sourceId: source.sourceId });
  }
  const unsignedManifest = { mappingVersion: 1, acquiredAt: "2026-07-10T12:00:00.000Z", snapshots: entries };
  const manifest = { ...unsignedManifest, manifestSha256: sha256(canonicalJson(unsignedManifest)) };
  await writeFile(join(directory, "manifest.json"), `${canonicalJson(manifest)}\n`);
  return { directory, manifest };
};

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("Airtable history import manifest and CLI", () => {
  it("defaults to offline dry-run and never creates a database client", async () => {
    const { directory, manifest } = await writeArchive();
    let databaseCalls = 0;
    const output = [];

    const report = await runHistoryImportCli({
      args: ["--snapshot-dir", directory],
      env: {},
      createSql: () => {
        databaseCalls += 1;
        throw new Error("database must not be accessed");
      },
      stdout: (value) => output.push(value),
    });

    expect(report).toMatchObject({ mode: "dry-run", manifestSha256: manifest.manifestSha256, sourceRecordCount: 1858, unresolvedCount: 0 });
    expect(databaseCalls).toBe(0);
    expect(output).toEqual([`${JSON.stringify(report, null, 2)}\n`]);
  });

  it("rejects unknown, duplicate, and conflicting CLI arguments", () => {
    for (const args of [
      ["--wat"],
      ["--snapshot-dir", "/one", "--snapshot-dir", "/two"],
      ["--snapshot-dir", "/one", "--dry-run", "--apply"],
      ["--snapshot-dir", "/one", "--apply", "--inspect"],
      ["--snapshot-dir"],
      ["--snapshot-dir", "/one", "--manifest-sha256"],
    ]) expect(() => parseHistoryImportArgs(args)).toThrow();
  });

  it("requires DATABASE_URL for apply and inspection but not offline dry-run", async () => {
    const { directory, manifest } = await writeArchive();
    await expect(runHistoryImportCli({
      args: ["--snapshot-dir", directory, "--apply", "--manifest-sha256", manifest.manifestSha256],
      env: { ALLOW_ISJOBS_HISTORY_IMPORT: "IMPORT_VERIFIED_AIRTABLE_HISTORY" },
      createSql: () => { throw new Error("must validate before creating sql"); },
      stdout: () => {},
    })).rejects.toThrow("DATABASE_URL is required");
    await expect(runHistoryImportCli({
      args: ["--snapshot-dir", directory, "--inspect"],
      env: {},
      createSql: () => { throw new Error("must validate before creating sql"); },
      stdout: () => {},
    })).rejects.toThrow("DATABASE_URL is required");
  });

  it("independently verifies the manifest self-hash, mapping version, source IDs, file hashes, and counts", async () => {
    for (const mutation of [
      (manifest) => { manifest.manifestSha256 = "0".repeat(64); },
      (manifest) => { manifest.mappingVersion = 2; },
      (manifest) => { manifest.snapshots[0].sourceId = "shrWrong"; },
      (manifest) => { manifest.snapshots[0].count = 42; },
    ]) {
      const { directory } = await writeArchive();
      const manifestPath = join(directory, "manifest.json");
      const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
      mutation(manifest);
      await writeFile(manifestPath, `${canonicalJson(manifest)}\n`);
      await expect(loadHistoryImportPlan({ snapshotDirectory: directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow();
    }

    const changed = await writeArchive();
    await writeFile(join(changed.directory, "2022.json"), "{}\n");
    await expect(loadHistoryImportPlan({ snapshotDirectory: changed.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("SHA-256");
  });

  it("rejects unsafe filenames, symlinks, missing snapshots, and snapshot metadata drift", async () => {
    const unsafe = await writeArchive();
    const unsafeManifestPath = join(unsafe.directory, "manifest.json");
    const unsafeManifest = JSON.parse(await readFile(unsafeManifestPath, "utf8"));
    unsafeManifest.snapshots[0].filename = "../2022.json";
    const unsignedUnsafeManifest = { ...unsafeManifest };
    delete unsignedUnsafeManifest.manifestSha256;
    unsafeManifest.manifestSha256 = sha256(canonicalJson(unsignedUnsafeManifest));
    await writeFile(unsafeManifestPath, `${canonicalJson(unsafeManifest)}\n`);
    await expect(loadHistoryImportPlan({ snapshotDirectory: unsafe.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("safe relative filename");

    const linked = await writeArchive();
    await rm(join(linked.directory, "2022.json"));
    await symlink(join(linked.directory, "2023.json"), join(linked.directory, "2022.json"));
    await expect(loadHistoryImportPlan({ snapshotDirectory: linked.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("regular non-symlink file");

    const missing = await writeArchive();
    const missingManifestPath = join(missing.directory, "manifest.json");
    const missingManifest = JSON.parse(await readFile(missingManifestPath, "utf8"));
    missingManifest.snapshots.pop();
    const unsignedMissingManifest = { ...missingManifest };
    delete unsignedMissingManifest.manifestSha256;
    missingManifest.manifestSha256 = sha256(canonicalJson(unsignedMissingManifest));
    await writeFile(missingManifestPath, `${canonicalJson(missingManifest)}\n`);
    await expect(loadHistoryImportPlan({ snapshotDirectory: missing.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("exactly four snapshots");

    const drift = await writeArchive();
    const snapshotPath = join(drift.directory, "2022.json");
    const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
    snapshot.sourceId = "shrWrong";
    const contents = `${canonicalJson(snapshot)}\n`;
    await writeFile(snapshotPath, contents);
    const manifestPath = join(drift.directory, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.snapshots[0].sha256 = sha256(contents);
    const unsignedManifest = { ...manifest };
    delete unsignedManifest.manifestSha256;
    manifest.manifestSha256 = sha256(canonicalJson(unsignedManifest));
    await writeFile(manifestPath, `${canonicalJson(manifest)}\n`);
    await expect(loadHistoryImportPlan({ snapshotDirectory: drift.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("source ID");
  });

  it("rejects apply confirmation and exact manifest-hash mismatches before DB access", async () => {
    const { directory, manifest } = await writeArchive();
    let databaseCalls = 0;
    const createSql = () => {
      databaseCalls += 1;
      throw new Error("database must not be accessed");
    };
    for (const [env, hash, message] of [
      [{ DATABASE_URL: "postgres://example.invalid/isjobs" }, manifest.manifestSha256, "ALLOW_ISJOBS_HISTORY_IMPORT"],
      [{ DATABASE_URL: "postgres://example.invalid/isjobs", ALLOW_ISJOBS_HISTORY_IMPORT: "IMPORT_VERIFIED_AIRTABLE_HISTORY" }, "f".repeat(64), "Manifest SHA-256 does not match"],
    ]) {
      await expect(runHistoryImportCli({
        args: ["--snapshot-dir", directory, "--apply", "--manifest-sha256", hash],
        env,
        createSql,
        stdout: () => {},
      })).rejects.toThrow(message);
    }
    expect(databaseCalls).toBe(0);
  });
});

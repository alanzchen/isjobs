import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { mkdtemp, open, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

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
  "2022": { label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on", applicationId: "appGywEK5fv73jvVz", tableId: "tblawvU1429xtLcJp", viewId: "shrpQ0sicX994ayCb", count: 43 },
  "2023": { label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on", applicationId: "appyT2AUb4qWfC44W", tableId: "tbl2R1QbaR4mF4LSM", viewId: "shrYn086xzhZwpFlm", count: 620 },
  "2024": { label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on", applicationId: "appAGmoafes6vPLqp", tableId: "tbl4ElEre16wVhsef", viewId: "shrlqLhTiOYy9BUTF", count: 612 },
  "2025": { label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on", applicationId: "apppdcyC4WLog15Px", tableId: "tbl4ElEre16wVhsef", viewId: "shrqLLVxUzDjYRjlT", count: 583 },
};

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const temporaryDirectories = [];
const noOverrides = Object.freeze({ records: Object.freeze({}), institutions: Object.freeze({}) });
const runTestHistoryImportCli = (options) => runHistoryImportCli({ ...options, overrides: noOverrides });

const unsignedManifest = (manifest) => {
  const unsigned = { ...manifest };
  delete unsigned.manifestSha256;
  return unsigned;
};

const writeManifest = (directory, manifest) => writeFile(
  join(directory, "manifest.json"),
  `${canonicalJson({ ...manifest, manifestSha256: sha256(canonicalJson(unsignedManifest(manifest))) })}\n`,
);

const markerFor = (query) => /history_import:([a-z_]+)/u.exec(query)?.[1] ?? "unmarked";

const runExecutable = (args, env) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ["scripts/import-airtable-history.mjs", ...args], {
    cwd: process.cwd(),
    env,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.once("error", reject);
  child.once("close", (code) => resolve({ code, stdout, stderr }));
});

const createFifo = (path) => new Promise((resolve, reject) => {
  const child = spawn("mkfifo", [path]);
  child.once("error", reject);
  child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`mkfifo exited ${code}`)));
});

const settlesPromptly = async (promise) => {
  let timeout;
  try {
    return await Promise.race([
      promise.then(() => "settled", () => "settled"),
      new Promise((resolve) => { timeout = setTimeout(() => resolve("timed-out"), 100); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
};

const writeArchive = async () => {
  const directory = await mkdtemp(join(tmpdir(), "isjobs-history-import-"));
  temporaryDirectories.push(directory);
  const entries = [];
  for (const [slug, source] of Object.entries(archiveSources)) {
    const snapshot = {
      slug,
      label: source.label,
      sharedViewUrl: source.sharedViewUrl,
      applicationId: source.applicationId,
      tableId: source.tableId,
      viewId: source.viewId,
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
    entries.push({ slug, filename, sha256: sha256(contents), count: source.count, sharedViewUrl: source.sharedViewUrl, applicationId: source.applicationId, tableId: source.tableId, viewId: source.viewId });
  }
  const unsignedManifest = { mappingVersion: 2, acquiredAt: "2026-07-10T12:00:00.000Z", snapshots: entries };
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

    const report = await runTestHistoryImportCli({
      args: ["--snapshot-dir", directory],
      env: {},
      createSql: () => {
        databaseCalls += 1;
        throw new Error("database must not be accessed");
      },
      stdout: (value) => output.push(value),
    });

    expect(report).toMatchObject({ mode: "dry-run", manifestSha256: manifest.manifestSha256, sourceRecordCount: 1858, unresolvedCount: 0 });
    expect(report.seasonReconciliation).toEqual([
      { slug: "2022", sourceRecords: 43, jobs: 43, provenance: 43 },
      { slug: "2023", sourceRecords: 620, jobs: 620, provenance: 620 },
      { slug: "2024", sourceRecords: 612, jobs: 612, provenance: 612 },
      { slug: "2025", sourceRecords: 583, jobs: 583, provenance: 583 },
    ]);
    expect(report).toMatchObject({ coalesced: [], sharedUrls: [], overrides: [], unresolved: [] });
    expect(databaseCalls).toBe(0);
    expect(output).toEqual([`${JSON.stringify(report, null, 2)}\n`]);
  });

  it("loads reviewed overrides by default and rejects snapshots that do not contain their records", async () => {
    const { directory } = await writeArchive();
    await expect(runHistoryImportCli({
      args: ["--snapshot-dir", directory],
      env: {},
      stdout: () => {},
    })).rejects.toThrow("record override");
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

  it("accepts only the three exact modes with one snapshot directory", () => {
    const directory = "/snapshots";
    const hash = "a".repeat(64);

    expect(parseHistoryImportArgs(["--snapshot-dir", directory])).toEqual({ mode: "dry-run", snapshotDirectory: directory });
    expect(parseHistoryImportArgs(["--snapshot-dir", directory, "--dry-run"])).toEqual({ mode: "dry-run", snapshotDirectory: directory });
    expect(parseHistoryImportArgs(["--snapshot-dir", directory, "--inspect"])).toEqual({ mode: "inspect", snapshotDirectory: directory });
    expect(parseHistoryImportArgs(["--snapshot-dir", directory, "--apply", "--manifest-sha256", hash])).toEqual({ mode: "apply", snapshotDirectory: directory, manifestSha256: hash });
    for (const args of [
      ["--dry-run"],
      ["--snapshot-dir", directory, "--manifest-sha256", hash],
      ["--snapshot-dir", directory, "--apply"],
      ["--snapshot-dir", directory, "--apply", "--manifest-sha256", hash.toUpperCase()],
    ]) expect(() => parseHistoryImportArgs(args)).toThrow();
  });

  it("requires DATABASE_URL for apply and inspection but not offline dry-run", async () => {
    const { directory, manifest } = await writeArchive();
    await expect(runTestHistoryImportCli({
      args: ["--snapshot-dir", directory, "--apply", "--manifest-sha256", manifest.manifestSha256],
      env: { ALLOW_ISJOBS_HISTORY_IMPORT: "IMPORT_VERIFIED_AIRTABLE_HISTORY" },
      createSql: () => { throw new Error("must validate before creating sql"); },
      stdout: () => {},
    })).rejects.toThrow("DATABASE_URL is required");
    await expect(runTestHistoryImportCli({
      args: ["--snapshot-dir", directory, "--inspect"],
      env: {},
      createSql: () => { throw new Error("must validate before creating sql"); },
      stdout: () => {},
    })).rejects.toThrow("DATABASE_URL is required");
  });

  it("independently verifies the manifest self-hash, mapping version, source metadata, file hashes, and counts", async () => {
    for (const mutation of [
      (manifest) => { manifest.manifestSha256 = "0".repeat(64); },
      (manifest) => { manifest.mappingVersion = 1; },
      (manifest) => { manifest.snapshots[0].applicationId = "appWrong"; },
      (manifest) => { manifest.snapshots[0].tableId = "tblWrong"; },
      (manifest) => { manifest.snapshots[0].viewId = "shrWrong"; },
      (manifest) => { manifest.snapshots[0].sharedViewUrl = "https://airtable.com/embed/shrWrong"; },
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
    snapshot.viewId = "shrWrong";
    const contents = `${canonicalJson(snapshot)}\n`;
    await writeFile(snapshotPath, contents);
    const manifestPath = join(drift.directory, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.snapshots[0].sha256 = sha256(contents);
    const unsignedManifest = { ...manifest };
    delete unsignedManifest.manifestSha256;
    manifest.manifestSha256 = sha256(canonicalJson(unsignedManifest));
    await writeFile(manifestPath, `${canonicalJson(manifest)}\n`);
    await expect(loadHistoryImportPlan({ snapshotDirectory: drift.directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("source metadata");
  });

  it("rejects a symlinked manifest before reading it", async () => {
    const { directory } = await writeArchive();
    await rm(join(directory, "manifest.json"));
    await symlink(join(directory, "2022.json"), join(directory, "manifest.json"));

    await expect(loadHistoryImportPlan({ snapshotDirectory: directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("regular non-symlink file");
  });

  it("rejects a manifest FIFO promptly and closes its descriptor", async () => {
    const { directory } = await writeArchive();
    const manifestPath = join(directory, "manifest.json");
    await rm(manifestPath);
    await createFifo(manifestPath);
    const loading = loadHistoryImportPlan({ snapshotDirectory: directory, overrides: { records: {}, institutions: {} } });
    const outcome = await settlesPromptly(loading);
    let writer;
    try {
      if (outcome === "timed-out") writer = await open(manifestPath, constants.O_WRONLY);
      await expect(loading).rejects.toThrow("regular non-symlink file");
      expect(outcome).toBe("settled");
      await expect(open(manifestPath, constants.O_WRONLY | constants.O_NONBLOCK)).rejects.toMatchObject({ code: "ENXIO" });
    } finally {
      await writer?.close();
    }
  });

  it("rejects a symlinked snapshot directory", async () => {
    const { directory } = await writeArchive();
    const linkedDirectory = `${directory}-link`;
    temporaryDirectories.push(linkedDirectory);
    await symlink(directory, linkedDirectory, "dir");

    await expect(loadHistoryImportPlan({ snapshotDirectory: linkedDirectory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("existing real non-symlink directory");
  });

  it("rejects a snapshot directory reached through a symlink component", async () => {
    const { directory } = await writeArchive();
    const wrapper = await mkdtemp(join(tmpdir(), "isjobs-history-component-"));
    temporaryDirectories.push(wrapper);
    const linkedParent = join(wrapper, "linked-parent");
    await symlink(dirname(directory), linkedParent, "dir");
    const pathThroughLink = join(linkedParent, basename(directory));

    await expect(loadHistoryImportPlan({ snapshotDirectory: pathThroughLink, overrides: { records: {}, institutions: {} } })).rejects.toThrow("existing real non-symlink directory");
  });

  it("rejects nested snapshot filenames even when the manifest hash is valid", async () => {
    const { directory } = await writeArchive();
    const manifest = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
    manifest.snapshots[0].filename = "nested/2022.json";
    await writeManifest(directory, manifest);

    await expect(loadHistoryImportPlan({ snapshotDirectory: directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("safe relative filename");
  });

  it("rejects snapshot labels that drift from the verified source configuration", async () => {
    const { directory } = await writeArchive();
    const snapshotPath = join(directory, "2022.json");
    const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
    snapshot.label = "wrong label";
    const contents = `${canonicalJson(snapshot)}\n`;
    await writeFile(snapshotPath, contents);
    const manifest = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
    manifest.snapshots[0].sha256 = sha256(contents);
    await writeManifest(directory, manifest);

    await expect(loadHistoryImportPlan({ snapshotDirectory: directory, overrides: { records: {}, institutions: {} } })).rejects.toThrow("label");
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
      await expect(runTestHistoryImportCli({
        args: ["--snapshot-dir", directory, "--apply", "--manifest-sha256", hash],
        env,
        createSql,
        stdout: () => {},
      })).rejects.toThrow(message);
    }
    expect(databaseCalls).toBe(0);
  });

  it("rejects invalid stdout before creating a database client for inspection or apply", async () => {
    const { directory, manifest } = await writeArchive();
    let databaseCalls = 0;
    const createSql = () => {
      databaseCalls += 1;
      return undefined;
    };
    for (const [args, env] of [
      [["--snapshot-dir", directory, "--inspect"], { DATABASE_URL: "postgres://example.invalid/isjobs" }],
      [["--snapshot-dir", directory, "--apply", "--manifest-sha256", manifest.manifestSha256], { DATABASE_URL: "postgres://example.invalid/isjobs", ALLOW_ISJOBS_HISTORY_IMPORT: "IMPORT_VERIFIED_AIRTABLE_HISTORY" }],
    ]) {
      await expect(runTestHistoryImportCli({ args, env, createSql, stdout: null })).rejects.toThrow("stdout must be a function");
    }
    expect(databaseCalls).toBe(0);
  });

  it("keeps invalid executable invocations generic and secret-free", async () => {
    const credentialMarker = "credential-marker-must-not-appear";
    const result = await runExecutable(["--wat"], {
      ...process.env,
      DATABASE_URL: `postgres://user:${credentialMarker}@example.invalid/isjobs`,
    });

    expect(result).toEqual({
      code: 1,
      stdout: "",
      stderr: "History import failed. Review the validated input and invocation.\n",
    });
    expect(`${result.stdout}${result.stderr}`).not.toContain(credentialMarker);
  });

  it("inspects through the adapter and always closes its database client", async () => {
    const { directory, manifest } = await writeArchive();
    let ended = 0;
    const tx = {
      unsafe: async (query) => {
        if (markerFor(query) === "migration") return [{ version: "0003", name: "airtable_history_import", checksum: "9926d15ba198f8dee7a9c5c3f07e4200c7e8b72933b8bfd4affd1675ded821a7" }];
        if (markerFor(query) === "inspect") return [{ batches: 1, jobs: 2, provenance: 3 }];
        throw new Error("unexpected inspection query");
      },
    };
    const sql = {
      begin: async (callback) => callback(tx),
      end: async () => { ended += 1; },
    };

    const report = await runTestHistoryImportCli({
      args: ["--snapshot-dir", directory, "--inspect"],
      env: { DATABASE_URL: "postgres://example.invalid/isjobs" },
      createSql: () => sql,
      stdout: () => {},
    });

    expect(report).toMatchObject({ mode: "inspect", manifestSha256: manifest.manifestSha256, current: { batches: 1, jobs: 2, provenance: 3 } });
    expect(ended).toBe(1);
  });

  it("routes apply through the adapter and closes the client when the adapter rejects", async () => {
    const { directory, manifest } = await writeArchive();
    let ended = 0;
    const sql = {
      begin: async (callback) => callback({
        unsafe: async (query) => {
          if (markerFor(query) === "lock") throw new Error("apply adapter reached");
          throw new Error("unexpected apply query");
        },
      }),
      end: async () => { ended += 1; },
    };

    await expect(runTestHistoryImportCli({
      args: ["--snapshot-dir", directory, "--apply", "--manifest-sha256", manifest.manifestSha256],
      env: { DATABASE_URL: "postgres://example.invalid/isjobs", ALLOW_ISJOBS_HISTORY_IMPORT: "IMPORT_VERIFIED_AIRTABLE_HISTORY" },
      createSql: () => sql,
      stdout: () => {},
    })).rejects.toThrow("apply adapter reached");
    expect(ended).toBe(1);
  });
});

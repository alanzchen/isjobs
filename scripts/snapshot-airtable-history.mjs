import { createHash, randomUUID } from "node:crypto";
import { chmod, lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expectedHistoryCounts, historySources } from "./lib/airtable-history.mjs";
import { readPublicSharedView } from "./lib/airtable-shared-view.mjs";

export const snapshotArchiveRoot = process.env.VITEST === "true"
  ? resolve(tmpdir(), `isjobs-airtable-history-test-${process.pid}`)
  : "/home/ubuntu/sys_admin/archive/isjobs-airtable-import";
const ARCHIVE_ROW_FIELDS = Object.freeze([
  "createdTime", "deadline", "position", "recordId", "region", "school",
  "schoolDepartment", "startDate", "tenureTrack", "type", "university", "url",
]);
const ARCHIVE_SOURCE_FIELDS = Object.freeze(["slug", "label", "sharedViewUrl", "applicationId", "tableId", "viewId"]);
const ARCHIVE_SNAPSHOT_FIELDS = Object.freeze([...ARCHIVE_SOURCE_FIELDS, "rows"]);
const ARCHIVE_SNAPSHOT_FIELD_SET = new Set(ARCHIVE_SNAPSHOT_FIELDS);

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

const writePrivateAtomically = async (filename, contents) => {
  await mkdir(dirname(filename), { recursive: true, mode: 0o700 });
  const temporaryFilename = `${filename}.${randomUUID()}.tmp`;
  await writeFile(temporaryFilename, contents, { encoding: "utf8", mode: 0o600 });
  await chmod(temporaryFilename, 0o600);
  await rename(temporaryFilename, filename);
  await chmod(filename, 0o600);
};

const isCalendarDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const validateArchiveDirectory = async (outputDirectory) => {
  const root = resolve(snapshotArchiveRoot);
  const directory = resolve(outputDirectory);
  if (dirname(directory) !== root || !isCalendarDate(basename(directory))) {
    throw new Error("Output directory must be exactly one YYYY-MM-DD child of the archive root");
  }
  const rootStats = await lstat(root).catch(() => null);
  if (!rootStats?.isDirectory() || rootStats.isSymbolicLink()) throw new Error("Archive root must be an existing non-symlink directory");
  const outputStats = await lstat(directory).catch(() => null);
  if (outputStats?.isSymbolicLink()) throw new Error("Output directory must not be a symlink");
  if (outputStats) throw new Error("Output directory already exists");
  return { root, directory };
};

const isSanitizedArchiveRow = (row) => {
  if (!row || Array.isArray(row) || typeof row !== "object") return false;
  const keys = Object.keys(row).sort();
  if (keys.length !== ARCHIVE_ROW_FIELDS.length || keys.some((key, index) => key !== [...ARCHIVE_ROW_FIELDS].sort()[index])) return false;
  return ARCHIVE_ROW_FIELDS.every((field) => field === "type"
    ? Array.isArray(row.type) && row.type.every((value) => typeof value === "string")
    : typeof row[field] === "string");
};

const hasExactSnapshotFields = (snapshot) => {
  if (!snapshot || Array.isArray(snapshot) || typeof snapshot !== "object") return false;
  const keys = Object.keys(snapshot);
  return keys.length === ARCHIVE_SNAPSHOT_FIELDS.length && keys.every((key) => ARCHIVE_SNAPSHOT_FIELD_SET.has(key));
};

const validateSnapshots = (snapshots, acquiredAt) => {
  if (!Array.isArray(snapshots) || typeof acquiredAt !== "string" || Number.isNaN(Date.parse(acquiredAt)) || new Date(acquiredAt).toISOString() !== acquiredAt) {
    throw new Error("Snapshot metadata is invalid");
  }
  const sourceBySlug = new Map(historySources.map((source) => [source.slug, source]));
  const seen = new Set();
  const entries = snapshots.map((snapshot) => {
    const source = sourceBySlug.get(snapshot?.slug);
    if (!source) throw new Error(`Unsupported history snapshot: ${snapshot?.slug ?? "(missing)"}`);
    if (seen.has(snapshot.slug)) throw new Error(`Duplicate history snapshot: ${snapshot.slug}`);
    seen.add(snapshot.slug);
    const sourceMetadataMatches = ARCHIVE_SOURCE_FIELDS.every((field) => typeof snapshot[field] === "string" && snapshot[field] === source[field]);
    if (!hasExactSnapshotFields(snapshot) || !sourceMetadataMatches || !Array.isArray(snapshot.rows)) {
      throw new Error(`${snapshot.slug}: snapshot metadata is invalid`);
    }
    const invalidRow = snapshot.rows.findIndex((row) => !isSanitizedArchiveRow(row));
    if (invalidRow !== -1) throw new Error(`${snapshot.slug}: row ${invalidRow + 1} is invalid`);
    if (snapshot.rows.length !== expectedHistoryCounts[snapshot.slug]) {
      throw new Error(`${snapshot.slug}: expected ${expectedHistoryCounts[snapshot.slug]} records, received ${snapshot.rows.length}`);
    }
    const filename = `${snapshot.slug}.json`;
    const contents = `${canonicalJson(snapshot)}\n`;
    return {
      slug: snapshot.slug,
      filename,
      sha256: sha256(contents),
      count: snapshot.rows.length,
      sharedViewUrl: snapshot.sharedViewUrl,
      applicationId: snapshot.applicationId,
      tableId: snapshot.tableId,
      viewId: snapshot.viewId,
      contents,
    };
  });
  const expectedTotal = Object.values(expectedHistoryCounts).reduce((total, count) => total + count, 0);
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (seen.size !== historySources.length || total !== expectedTotal) throw new Error(`Snapshot counts do not reconcile: expected ${expectedTotal} records total, received ${total}`);
  return entries;
};

export const writeSnapshotArchive = async ({ outputDirectory, snapshots, acquiredAt }) => {
  if (!outputDirectory) throw new Error("outputDirectory is required");
  const { root, directory } = await validateArchiveDirectory(outputDirectory);
  const validatedEntries = validateSnapshots(snapshots, acquiredAt);
  const stagingDirectory = resolve(root, `.${basename(directory)}-${randomUUID()}`);
  const entries = validatedEntries.map(({ contents, ...entry }) => entry);
  const unsignedManifest = { mappingVersion: 2, acquiredAt, snapshots: entries };
  const manifest = { ...unsignedManifest, manifestSha256: sha256(canonicalJson(unsignedManifest)) };
  try {
    await mkdir(stagingDirectory, { mode: 0o700 });
    for (const { filename, contents } of validatedEntries) await writePrivateAtomically(resolve(stagingDirectory, filename), contents);
    await writePrivateAtomically(resolve(stagingDirectory, "manifest.json"), `${canonicalJson(manifest)}\n`);
    await rename(stagingDirectory, directory);
    return manifest;
  } catch (error) {
    await rm(stagingDirectory, { recursive: true, force: true });
    throw error;
  }
};

const outputDirectoryFromArgs = async (args) => {
  if (args.length !== 2 || args[0] !== "--output" || !args[1]) throw new Error("Usage: npm run history:snapshot -- --output <directory>");
  return validateArchiveDirectory(args[1]);
};

export const runSnapshotCli = async ({ args, fetchImpl } = {}) => {
  const { directory } = await outputDirectoryFromArgs(args ?? process.argv.slice(2));
  if (typeof fetchImpl !== "function") throw new Error("fetchImpl is required");
  const snapshots = await Promise.all(historySources.map((source) => readPublicSharedView(source, { fetchImpl })));
  const manifest = await writeSnapshotArchive({ outputDirectory: directory, snapshots, acquiredAt: new Date().toISOString() });
  return { directory, manifest };
};

const main = async () => {
  const { directory, manifest } = await runSnapshotCli({ args: process.argv.slice(2), fetchImpl: fetch });
  console.log(`Wrote ${manifest.snapshots.length} snapshots to ${directory}`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readFile, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

import { normalizeHistorySnapshots, expectedHistoryCounts, historySources } from "./lib/airtable-history.mjs";
import { applyHistoryImport, inspectHistoryImport } from "./lib/airtable-history-db.mjs";

const CONFIRMATION = "IMPORT_VERIFIED_AIRTABLE_HISTORY";
const MANIFEST_FILENAME = "manifest.json";
const SHA256 = /^[a-f0-9]{64}$/u;
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const sourceMetadataFields = Object.freeze(["sharedViewUrl", "applicationId", "tableId", "viewId"]);

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const isObject = (value) => value && !Array.isArray(value) && typeof value === "object";
const hasExactKeys = (value, keys) => isObject(value)
  && Object.keys(value).length === keys.length
  && keys.every((key) => Object.hasOwn(value, key));

const readRegularFile = async (directory, filename) => {
  const path = join(directory, filename);
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    throw new Error(`${filename} must be a regular non-symlink file`);
  }
  try {
    if (!(await handle.stat()).isFile()) throw new Error(`${filename} must be a regular non-symlink file`);
    return await handle.readFile();
  } finally {
    await handle.close();
  }
};

const verifiedSnapshotDirectory = async (snapshotDirectory) => {
  const directory = resolve(snapshotDirectory);
  let stats;
  let canonicalDirectory;
  try {
    stats = await lstat(directory);
    canonicalDirectory = await realpath(directory);
  } catch {
    throw new Error("snapshotDirectory must be an existing real non-symlink directory");
  }
  if (!stats.isDirectory() || stats.isSymbolicLink() || canonicalDirectory !== directory) {
    throw new Error("snapshotDirectory must be an existing real non-symlink directory");
  }
  return directory;
};

const parseJson = (contents, filename) => {
  try {
    return JSON.parse(contents);
  } catch {
    throw new Error(`${filename} must contain valid JSON`);
  }
};

const isIsoTimestamp = (value) => typeof value === "string"
  && !Number.isNaN(Date.parse(value))
  && new Date(value).toISOString() === value;

const validateManifest = (manifest) => {
  if (!hasExactKeys(manifest, ["mappingVersion", "acquiredAt", "snapshots", "manifestSha256"])) throw new Error("Manifest metadata is invalid");
  if (manifest.mappingVersion !== 2) throw new Error("Manifest mappingVersion must equal 2");
  if (!isIsoTimestamp(manifest.acquiredAt)) throw new Error("Manifest acquiredAt is invalid");
  if (!SHA256.test(manifest.manifestSha256)) throw new Error("Manifest SHA-256 is invalid");
  const unsignedManifest = { ...manifest };
  delete unsignedManifest.manifestSha256;
  if (sha256(canonicalJson(unsignedManifest)) !== manifest.manifestSha256) throw new Error("Manifest SHA-256 does not match its canonical contents");
  if (!Array.isArray(manifest.snapshots) || manifest.snapshots.length !== historySources.length) throw new Error("Manifest must contain exactly four snapshots");

  for (const [index, source] of historySources.entries()) {
    const entry = manifest.snapshots[index];
    if (!hasExactKeys(entry, ["slug", "filename", "sha256", "count", ...sourceMetadataFields])) throw new Error("Manifest snapshot metadata is invalid");
    if (!/^[^/\\]+\.json$/u.test(entry.filename)) throw new Error(`${source.slug}: manifest filename must be a safe relative filename`);
    if (entry.slug !== source.slug || entry.filename !== `${source.slug}.json`) throw new Error(`${source.slug}: manifest source filename is invalid`);
    if (sourceMetadataFields.some((field) => entry[field] !== source[field])) throw new Error(`${source.slug}: manifest source metadata is invalid`);
    if (entry.count !== expectedHistoryCounts[source.slug]) throw new Error(`${source.slug}: manifest count is invalid`);
    if (!SHA256.test(entry.sha256)) throw new Error(`${source.slug}: manifest file SHA-256 is invalid`);
  }
  return manifest;
};

const validateSnapshot = ({ snapshot, entry, source }) => {
  if (!hasExactKeys(snapshot, ["slug", "label", ...sourceMetadataFields, "rows"])) throw new Error(`${entry.filename}: snapshot metadata is invalid`);
  if (snapshot.slug !== source.slug) throw new Error(`${entry.filename}: snapshot slug does not match manifest`);
  if (snapshot.label !== source.label) throw new Error(`${entry.filename}: snapshot label does not match source configuration`);
  if (sourceMetadataFields.some((field) => snapshot[field] !== entry[field] || snapshot[field] !== source[field])) {
    throw new Error(`${entry.filename}: snapshot source metadata does not match manifest`);
  }
  if (!Array.isArray(snapshot.rows) || snapshot.rows.length !== entry.count) throw new Error(`${entry.filename}: snapshot count does not match manifest`);
};

export const loadHistoryImportPlan = async ({ snapshotDirectory, overrides = { records: {}, institutions: {} } }) => {
  if (typeof snapshotDirectory !== "string" || !snapshotDirectory) throw new Error("snapshotDirectory is required");
  const directory = await verifiedSnapshotDirectory(snapshotDirectory);
  const manifestContents = await readRegularFile(directory, MANIFEST_FILENAME);
  const manifest = validateManifest(parseJson(manifestContents.toString("utf8"), MANIFEST_FILENAME));
  const snapshots = [];
  for (const [index, source] of historySources.entries()) {
    const entry = manifest.snapshots[index];
    const contents = await readRegularFile(directory, entry.filename);
    if (sha256(contents) !== entry.sha256) throw new Error(`${entry.filename}: SHA-256 does not match manifest`);
    const snapshot = parseJson(contents.toString("utf8"), entry.filename);
    validateSnapshot({ snapshot, entry, source });
    snapshots.push(snapshot);
  }
  return { ...normalizeHistorySnapshots({ snapshots, overrides }), manifest, snapshots };
};

export const parseHistoryImportArgs = (args) => {
  if (!Array.isArray(args)) throw new Error("CLI arguments must be an array");
  let snapshotDirectory;
  let manifestSha256;
  let mode;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--snapshot-dir" || argument === "--manifest-sha256") {
      const value = args[index + 1];
      if (typeof value !== "string" || !value || value.startsWith("--")) throw new Error(`${argument} requires a value`);
      index += 1;
      if (argument === "--snapshot-dir") {
        if (snapshotDirectory) throw new Error("--snapshot-dir may be specified only once");
        snapshotDirectory = value;
      } else {
        if (manifestSha256) throw new Error("--manifest-sha256 may be specified only once");
        manifestSha256 = value;
      }
      continue;
    }
    if (["--dry-run", "--inspect", "--apply"].includes(argument)) {
      if (mode) throw new Error("Exactly one import mode may be specified");
      mode = argument.slice(2);
      continue;
    }
    throw new Error(`Unknown argument: ${String(argument)}`);
  }
  if (!snapshotDirectory) throw new Error("--snapshot-dir is required");
  mode ??= "dry-run";
  if (mode === "apply") {
    if (!manifestSha256 || !SHA256.test(manifestSha256)) throw new Error("--apply requires --manifest-sha256 <64-lowercase-hex>");
    return { mode, snapshotDirectory, manifestSha256 };
  }
  if (manifestSha256) throw new Error("--manifest-sha256 is valid only with --apply");
  return { mode, snapshotDirectory };
};

const reviewedOverrides = async () => parseJson(
  (await readFile(join(scriptDirectory, "data", "airtable-history-overrides.json"))).toString("utf8"),
  "reviewed overrides",
);

const dryRunReport = (plan) => ({
  mode: "dry-run",
  manifestSha256: plan.manifest.manifestSha256,
  sourceRecordCount: plan.provenance.length,
  jobCount: plan.jobs.length,
  universityCount: plan.universities.length,
  provenanceCount: plan.provenance.length,
  coalescedCount: plan.report.coalesced.length,
  sharedUrlCount: plan.report.sharedUrls.length,
  unresolvedCount: plan.report.unresolved.length,
  seasonReconciliation: plan.report.seasons,
  coalesced: plan.report.coalesced,
  sharedUrls: plan.report.sharedUrls,
  overrides: plan.report.overrides,
  unresolved: plan.report.unresolved,
});

const printReport = (stdout, report) => {
  if (typeof stdout !== "function") throw new Error("stdout must be a function");
  stdout(`${JSON.stringify(report, null, 2)}\n`);
};

export const runHistoryImportCli = async ({ args, env = process.env, createSql = postgres, stdout = (value) => process.stdout.write(value), overrides } = {}) => {
  if (typeof stdout !== "function") throw new Error("stdout must be a function");
  const options = parseHistoryImportArgs(args ?? process.argv.slice(2));
  const plan = await loadHistoryImportPlan({
    snapshotDirectory: options.snapshotDirectory,
    overrides: overrides ?? await reviewedOverrides(),
  });
  if (options.mode === "dry-run") {
    const report = dryRunReport(plan);
    printReport(stdout, report);
    return report;
  }
  if (!env?.DATABASE_URL) throw new Error("DATABASE_URL is required for database modes");
  if (options.mode === "apply") {
    if (env.ALLOW_ISJOBS_HISTORY_IMPORT !== CONFIRMATION) throw new Error(`ALLOW_ISJOBS_HISTORY_IMPORT must equal ${CONFIRMATION}`);
    if (options.manifestSha256 !== plan.manifest.manifestSha256) throw new Error("Manifest SHA-256 does not match the verified manifest");
  }
  const sql = createSql(env.DATABASE_URL);
  try {
    const databaseReport = options.mode === "inspect"
      ? await inspectHistoryImport({ sql, plan })
      : await applyHistoryImport({ sql, plan, expectedManifestSha256: options.manifestSha256, confirmation: env.ALLOW_ISJOBS_HISTORY_IMPORT });
    const report = { mode: options.mode, ...databaseReport };
    printReport(stdout, report);
    return report;
  } finally {
    if (typeof sql?.end === "function") await sql.end();
  }
};

const main = async () => {
  await runHistoryImportCli({ args: process.argv.slice(2) });
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("History import failed. Review the validated input and invocation.");
    process.exitCode = 1;
  });
}

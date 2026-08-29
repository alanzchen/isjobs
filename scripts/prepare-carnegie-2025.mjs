import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { readSheet } from "read-excel-file/node";

import {
  createCarnegiePreparation,
  createReviewCandidateManifest,
  normalizeUniversityInput,
  renderCarnegieMigrationSql,
  sha256,
  validateCarnegieSource,
  validateCarnegieWorkbook,
  validateReviewedMappings,
} from "./lib/carnegie-2025.mjs";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(scriptDirectory, "data", "carnegie-2025-source.json");
const defaultReviewedPath = join(
  scriptDirectory,
  "data",
  "carnegie-2025-reviewed-mappings.json",
);
const formats = new Set([
  "report",
  "review-candidates",
  "migration-input",
  "migration",
]);

export function parseCarnegiePreparationArgs(args) {
  if (!Array.isArray(args)) throw new Error("CLI arguments must be an array");
  const options = { format: "report", reviewedPath: defaultReviewedPath };
  const seen = new Set();
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (!["--workbook", "--universities", "--reviewed", "--format"].includes(argument)) {
      throw new Error(`Unknown argument: ${String(argument)}`);
    }
    if (seen.has(argument)) throw new Error(`${argument} may be specified only once`);
    seen.add(argument);
    const value = args[index + 1];
    if (typeof value !== "string" || !value || value.startsWith("--")) {
      throw new Error(`${argument} requires a value`);
    }
    index += 1;
    const field = {
      "--workbook": "workbookPath",
      "--universities": "universitiesPath",
      "--reviewed": "reviewedPath",
      "--format": "format",
    }[argument];
    options[field] = value;
  }
  if (!options.workbookPath) throw new Error("--workbook is required");
  if (!options.universitiesPath) throw new Error("--universities is required");
  if (!formats.has(options.format)) throw new Error(`Unsupported output format ${options.format}`);
  return options;
}

export async function runCarnegiePreparationCli({
  args = process.argv.slice(2),
  stdout = (value) => process.stdout.write(value),
  readWorkbookSheet = readSheet,
} = {}) {
  if (typeof stdout !== "function") throw new Error("stdout must be a function");
  const options = parseCarnegiePreparationArgs(args);
  const [source, universityInput, reviewedInput, workbookBuffer] = await Promise.all([
    readJsonFile(sourcePath, 128_000, "Carnegie source metadata"),
    readJsonFile(options.universitiesPath, 20_000_000, "University input"),
    readJsonFile(options.reviewedPath, 5_000_000, "Reviewed mappings"),
    readRegularFile(options.workbookPath, 25_000_000, "Carnegie workbook"),
  ]);
  validateCarnegieSource(source);
  if (sha256(workbookBuffer) !== source.sha256) {
    throw new Error("Carnegie workbook SHA-256 does not match the pinned public data file");
  }

  const sheets = {};
  for (const sheetName of source.expectedSheets) {
    sheets[sheetName] = await readWorkbookSheet(workbookBuffer, sheetName);
  }
  const institutions = validateCarnegieWorkbook({ sheets, source });
  const universities = normalizeUniversityInput(universityInput);
  const reviewedMappings = validateReviewedMappings(
    reviewedInput,
    universities,
    institutions,
    source.sha256,
  );
  const preparation = createCarnegiePreparation({
    source,
    universities,
    institutions,
    reviewedMappings,
  });

  const output = {
    report: preparation.report,
    "review-candidates": createReviewCandidateManifest(preparation),
    "migration-input": preparation.migrationInput,
    migration: renderCarnegieMigrationSql(preparation.migrationInput),
  }[options.format];
  stdout(options.format === "migration"
    ? output
    : `${JSON.stringify(output, null, 2)}\n`);
  return preparation;
}

async function readJsonFile(path, maxBytes, label) {
  const buffer = await readRegularFile(path, maxBytes, label);
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new Error(`${label} must contain valid JSON`);
  }
}

async function readRegularFile(path, maxBytes, label) {
  const absolutePath = resolve(path);
  let handle;
  try {
    handle = await open(
      absolutePath,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch {
    throw new Error(`${label} must be a readable regular non-symlink file`);
  }
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || stats.size > maxBytes) {
      throw new Error(`${label} must be a regular file no larger than ${maxBytes} bytes`);
    }
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

const main = async () => {
  await runCarnegiePreparationCli();
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Carnegie preparation failed");
    process.exitCode = 1;
  });
}

import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { historySources } from "./lib/airtable-history.mjs";
import { readPublicSharedView } from "./lib/airtable-shared-view.mjs";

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

export const writeSnapshotArchive = async ({ outputDirectory, snapshots, acquiredAt }) => {
  if (!outputDirectory || !Array.isArray(snapshots) || typeof acquiredAt !== "string") throw new Error("outputDirectory, snapshots, and acquiredAt are required");
  const archiveDirectory = resolve(outputDirectory);
  const entries = [];
  for (const snapshot of snapshots) {
    if (!/^[a-z0-9-]+$/u.test(snapshot?.slug ?? "") || !Array.isArray(snapshot.rows) || typeof snapshot.sourceId !== "string") {
      throw new Error("Snapshot metadata is invalid");
    }
    const filename = `${snapshot.slug}.json`;
    const contents = `${canonicalJson(snapshot)}\n`;
    await writePrivateAtomically(resolve(archiveDirectory, filename), contents);
    entries.push({ slug: snapshot.slug, filename, sha256: sha256(contents), count: snapshot.rows.length, sourceId: snapshot.sourceId });
  }
  const unsignedManifest = { mappingVersion: 1, acquiredAt, snapshots: entries };
  const manifest = { ...unsignedManifest, manifestSha256: sha256(canonicalJson(unsignedManifest)) };
  await writePrivateAtomically(resolve(archiveDirectory, "manifest.json"), `${canonicalJson(manifest)}\n`);
  return manifest;
};

const outputDirectoryFromArgs = (args) => {
  const outputIndex = args.indexOf("--output");
  if (outputIndex === -1 || !args[outputIndex + 1] || outputIndex + 2 !== args.length) throw new Error("Usage: npm run history:snapshot -- --output <directory>");
  return args[outputIndex + 1];
};

const main = async () => {
  const snapshots = await Promise.all(historySources.map((source) => readPublicSharedView(source, { fetchImpl: fetch })));
  const manifest = await writeSnapshotArchive({ outputDirectory: outputDirectoryFromArgs(process.argv.slice(2)), snapshots, acquiredAt: new Date().toISOString() });
  console.log(`Wrote ${manifest.snapshots.length} snapshots to ${resolve(outputDirectoryFromArgs(process.argv.slice(2)))}`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

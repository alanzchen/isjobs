import { describe, expect, it } from "vitest";

import {
  applyHistoryImport,
  inspectHistoryImport,
} from "./airtable-history-db.mjs";

const manifestSha256 = "a".repeat(64);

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

const sources = [
  { slug: "2022", label: "2022-23", sourceId: "shrpQ0sicX994ayCb" },
  { slug: "2023", label: "2023-24", sourceId: "shrYn086xzhZwpFlm" },
  { slug: "2024", label: "2024-25", sourceId: "shrlqLhTiOYy9BUTF" },
  { slug: "2025", label: "2025-26", sourceId: "shrqLLVxUzDjYRjlT" },
];

const databasePlan = () => {
  const duplicateFingerprint = JSON.stringify(["2024", "example university", "Assistant Professor"]);
  const distinctFingerprint = JSON.stringify(["2024", "example university", "Professor"]);
  const duplicateRows = [rawRow("recDuplicateB"), rawRow("recDuplicateA")];
  const distinctRow = rawRow("recDistinct", {
    position: "Professor",
    type: ["Professor"],
  });
  const snapshots = sources.map((source) => ({
    ...source,
    rows: source.slug === "2024" ? [...duplicateRows, distinctRow] : [],
  }));
  return {
    manifest: {
      manifestSha256,
      mappingVersion: 1,
      acquiredAt: "2026-07-10T12:00:00.000Z",
      snapshots: snapshots.map(({ slug, sourceId, rows }) => ({
        slug,
        filename: `${slug}.json`,
        sha256: "b".repeat(64),
        count: rows.length,
        sourceId,
      })),
    },
    seasons: sources.map(({ slug, label }) => ({ slug, label })),
    maintainers: sources.map(({ slug }) => ({ season: slug, name: `Maintainer ${slug}` })),
    universities: [{ name: "Example University", key: "example university", region: "North America" }],
    aliases: [{ university: "Example University", name: "EXAMPLE UNIVERSITY" }],
    jobs: [
      {
        season: "2024",
        university: "Example University",
        position: "Assistant Professor",
        schoolDepartment: "School of Business",
        types: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        region: "North America",
        deadline: "2024-12-01",
        canonicalUrl: "https://jobs.example.edu/opening",
        createdAt: "2024-02-03T04:05:06.000Z",
        metadata: {},
        fingerprint: duplicateFingerprint,
        recordIds: ["recDuplicateB", "recDuplicateA"],
      },
      {
        season: "2024",
        university: "Example University",
        position: "Professor",
        schoolDepartment: "School of Business",
        types: ["Professor"],
        tenureTrack: "tenure_track",
        region: "North America",
        deadline: "2024-12-01",
        canonicalUrl: "https://jobs.example.edu/opening",
        createdAt: "2024-02-03T04:05:06.000Z",
        metadata: {},
        fingerprint: distinctFingerprint,
        recordIds: ["recDistinct"],
      },
    ],
    provenance: [
      { recordId: "recDuplicateA", season: "2024", jobFingerprint: duplicateFingerprint, createdAt: "2024-02-03T04:05:06.000Z" },
      { recordId: "recDuplicateB", season: "2024", jobFingerprint: duplicateFingerprint, createdAt: "2024-02-03T04:05:06.000Z" },
      { recordId: "recDistinct", season: "2024", jobFingerprint: distinctFingerprint, createdAt: "2024-02-03T04:05:06.000Z" },
    ],
    snapshots,
    report: {
      coalesced: [{ season: "2024", recordIds: ["recDuplicateA", "recDuplicateB"] }],
      sharedUrls: [],
      unresolved: [],
    },
  };
};

const protectedState = (suffix = "before") => [
  { name: "users", row_count: 1, row_sha256: `users-${suffix}` },
  { name: "sessions", row_count: 2, row_sha256: `sessions-${suffix}` },
  { name: "applications", row_count: 3, row_sha256: `applications-${suffix}` },
  { name: "season_2026", row_count: 1, row_sha256: `season-${suffix}` },
  { name: "season_2026_maintainers", row_count: 1, row_sha256: `maintainers-${suffix}` },
  { name: "preexisting_jobs", row_count: 5, row_sha256: `jobs-${suffix}` },
];

const defaultResponses = ({ inserted = 1, accounting = {} } = {}) => ({
  migration: [[{ version: "0003" }]],
  protected_state: [protectedState("stable"), protectedState("stable")],
  seasons: [[{ inserted_count: inserted ? 4 : 0 }]],
  maintainers: [[{ inserted_count: inserted ? 4 : 0 }]],
  universities: [[{ inserted_count: inserted }]],
  aliases: [[{ inserted_count: inserted }]],
  batches: [[{ inserted_count: inserted ? 4 : 0 }]],
  jobs: [[
    { fingerprint: databasePlan().jobs[0].fingerprint, job_id: "job-duplicate", inserted: Boolean(inserted) },
    { fingerprint: databasePlan().jobs[1].fingerprint, job_id: "job-distinct", inserted: Boolean(inserted) },
  ]],
  provenance: [[{ inserted_count: inserted ? 3 : 0 }]],
  accounting: [[{
    expected_jobs: 2,
    actual_jobs: 2,
    expected_provenance: 3,
    actual_provenance: 3,
    expected_distinct_source_ids: 3,
    actual_distinct_source_ids: 3,
    invalid_jobs: 0,
    multiply_mapped_records: 0,
    ...accounting,
  }]],
});

const markerFor = (query) => /history_import:([a-z_]+)/u.exec(query)?.[1] ?? "unmarked";

const recordingSql = (responses = defaultResponses()) => {
  const events = [];
  let transactionCount = 0;
  let committed = false;
  let rolledBack = false;
  const queues = Object.fromEntries(Object.entries(responses).map(([key, values]) => [key, [...values]]));
  const tx = async () => {
    throw new Error("Tagged transaction queries are not used by this test adapter");
  };
  tx.unsafe = async (query, parameters = []) => {
    const marker = markerFor(query);
    events.push({ marker, query, parameters, transactionId: "tx-1" });
    return queues[marker]?.shift() ?? [];
  };
  const sql = async () => {
    throw new Error("Queries must not use the root client");
  };
  sql.begin = async (callback) => {
    transactionCount += 1;
    events.push({ marker: "begin", transactionId: "tx-1" });
    try {
      const value = await callback(tx);
      committed = true;
      events.push({ marker: "commit", transactionId: "tx-1" });
      return value;
    } catch (error) {
      rolledBack = true;
      events.push({ marker: "rollback", transactionId: "tx-1" });
      throw error;
    }
  };
  return {
    sql,
    events,
    get transactionCount() { return transactionCount; },
    get committed() { return committed; },
    get rolledBack() { return rolledBack; },
  };
};

describe("transactional Airtable history database adapter", () => {
  it("rejects confirmation, manifest, and unresolved-plan failures before opening a transaction", async () => {
    for (const [options, message] of [
      [{ confirmation: "wrong" }, "ALLOW_ISJOBS_HISTORY_IMPORT"],
      [{ expectedManifestSha256: "f".repeat(64) }, "Manifest SHA-256 does not match"],
      [{ plan: { ...databasePlan(), report: { ...databasePlan().report, unresolved: ["recBad"] } } }, "unresolved"],
    ]) {
      const database = recordingSql();
      await expect(applyHistoryImport({
        sql: database.sql,
        plan: databasePlan(),
        expectedManifestSha256: manifestSha256,
        confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
        ...options,
      })).rejects.toThrow(message);
      expect(database.transactionCount).toBe(0);
    }
  });

  it("uses one transaction, takes one xact lock, and checks protected state around every write", async () => {
    const database = recordingSql(defaultResponses());

    const report = await applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    });

    expect(database.transactionCount).toBe(1);
    expect(database.committed).toBe(true);
    expect(database.events.filter(({ marker }) => marker === "lock")).toHaveLength(1);
    expect(database.events.filter(({ transactionId }) => transactionId !== "tx-1")).toEqual([]);
    const markers = database.events.map(({ marker }) => marker);
    const protectedIndexes = markers.map((marker, index) => marker === "protected_state" ? index : -1).filter((index) => index >= 0);
    const writeIndexes = markers.map((marker, index) => ["seasons", "maintainers", "universities", "aliases", "batches", "jobs", "provenance"].includes(marker) ? index : -1).filter((index) => index >= 0);
    expect(protectedIndexes).toHaveLength(2);
    expect(protectedIndexes[0]).toBeLessThan(Math.min(...writeIndexes));
    expect(protectedIndexes[1]).toBeGreaterThan(Math.max(...writeIndexes));
    expect(report.inserted).toEqual({
      seasons: 4,
      maintainers: 4,
      universities: 1,
      aliases: 1,
      batches: 4,
      jobs: 2,
      provenance: 3,
    });
    expect(JSON.stringify(report)).not.toContain("password_hash");
    expect(JSON.stringify(report)).not.toContain("token_hash");
  });

  it("maps exact duplicate records to one job and inserts one provenance row per source record", async () => {
    const database = recordingSql(defaultResponses());

    await applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    });

    const jobs = JSON.parse(database.events.find(({ marker }) => marker === "jobs").parameters[0]);
    const provenance = JSON.parse(database.events.find(({ marker }) => marker === "provenance").parameters[0]);
    const batches = JSON.parse(database.events.find(({ marker }) => marker === "batches").parameters[0]);
    expect(batches).toHaveLength(4);
    expect(batches.map((batch) => batch.sourceFile)).toEqual(["2022.json", "2023.json", "2024.json", "2025.json"]);
    expect(database.events.find(({ marker }) => marker === "batches").query).toContain("\"sourceFile\"");
    expect(database.events.find(({ marker }) => marker === "jobs").query).toContain("\"jobTypes\"");
    expect(database.events.find(({ marker }) => marker === "provenance").query).toContain("\"sourceRecordId\"");
    expect(jobs).toHaveLength(2);
    expect(jobs.find((job) => job.fingerprint === databasePlan().jobs[0].fingerprint)).toMatchObject({
      jobTypes: ["Assistant Professor"],
      legacyRecordId: "recDuplicateA",
    });
    expect(provenance).toHaveLength(3);
    expect(provenance.filter((row) => row.jobFingerprint === databasePlan().jobs[0].fingerprint).map((row) => row.sourceRecordId).sort()).toEqual([
      "recDuplicateA",
      "recDuplicateB",
    ]);
    expect(provenance.every((row) => Object.keys(row.rawRow).sort().join(",") === "createdTime,deadline,position,recordId,region,school,schoolDepartment,startDate,tenureTrack,type,university,url")).toBe(true);
  });

  it("reports a second apply as an idempotent insert no-op", async () => {
    const database = recordingSql(defaultResponses({ inserted: 0 }));

    const report = await applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    });

    expect(report.inserted).toEqual({
      seasons: 0,
      maintainers: 0,
      universities: 0,
      aliases: 0,
      batches: 0,
      jobs: 0,
      provenance: 0,
    });
  });

  it("rolls back on protected-state or accounting mismatch", async () => {
    const protectedMismatch = defaultResponses();
    protectedMismatch.protected_state = [protectedState("before"), protectedState("after")];
    const accountingMismatch = defaultResponses({ accounting: { actual_provenance: 2 } });

    for (const [responses, message] of [
      [protectedMismatch, "Protected database state changed"],
      [accountingMismatch, "Import accounting mismatch"],
    ]) {
      const database = recordingSql(responses);
      await expect(applyHistoryImport({
        sql: database.sql,
        plan: databasePlan(),
        expectedManifestSha256: manifestSha256,
        confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
      })).rejects.toThrow(message);
      expect(database.rolledBack).toBe(true);
      expect(database.committed).toBe(false);
    }
  });

  it("requires migration 0003 and inspects through a transaction client", async () => {
    const missingMigration = defaultResponses();
    missingMigration.migration = [[]];
    const database = recordingSql(missingMigration);
    await expect(inspectHistoryImport({ sql: database.sql, plan: databasePlan() })).rejects.toThrow("migration 0003");
    expect(database.rolledBack).toBe(true);
    expect(database.events.filter(({ marker }) => marker === "migration")).toHaveLength(1);
  });

  it("rejects missing or duplicate snapshot rows as an accounting failure", async () => {
    for (const mutate of [
      (plan) => { plan.snapshots.find((snapshot) => snapshot.slug === "2024").rows.pop(); },
      (plan) => { plan.snapshots.find((snapshot) => snapshot.slug === "2024").rows.push(rawRow("recDuplicateA")); },
      (plan) => { plan.snapshots.push({ ...plan.snapshots.find((snapshot) => snapshot.slug === "2022"), rows: [] }); },
    ]) {
      const plan = databasePlan();
      mutate(plan);
      const database = recordingSql();
      await expect(applyHistoryImport({
        sql: database.sql,
        plan,
        expectedManifestSha256: manifestSha256,
        confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
      })).rejects.toThrow("Import accounting failure");
      expect(database.transactionCount).toBe(0);
    }
  });
});

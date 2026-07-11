import { describe, expect, it } from "vitest";

import {
  applyHistoryImport,
  inspectHistoryImport,
} from "./airtable-history-db.mjs";

const manifestSha256 = "a".repeat(64);
const expectedHistoryCounts = Object.freeze({ "2022": 43, "2023": 620, "2024": 612, "2025": 583 });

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
  { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on", applicationId: "appGywEK5fv73jvVz", tableId: "tblawvU1429xtLcJp", viewId: "shrpQ0sicX994ayCb" },
  { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on", applicationId: "appyT2AUb4qWfC44W", tableId: "tbl2R1QbaR4mF4LSM", viewId: "shrYn086xzhZwpFlm" },
  { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on", applicationId: "appAGmoafes6vPLqp", tableId: "tbl4ElEre16wVhsef", viewId: "shrlqLhTiOYy9BUTF" },
  { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on", applicationId: "apppdcyC4WLog15Px", tableId: "tbl4ElEre16wVhsef", viewId: "shrqLLVxUzDjYRjlT" },
];

const buildDatabasePlan = () => {
  const snapshots = sources.map((source) => ({
    ...source,
    rows: Array.from({ length: expectedHistoryCounts[source.slug] }, (_, index) => {
      const recordId = source.slug === "2024" && index === 0 ? "recDuplicateA"
        : source.slug === "2024" && index === 1 ? "recDuplicateB"
          : source.slug === "2024" && index === 2 ? "recDistinct"
            : `rec${source.slug}-${String(index).padStart(4, "0")}`;
      return rawRow(recordId, {
        createdTime: recordId === "recDuplicateA" ? "2024-02-04T04:05:06.000Z"
          : recordId === "recDuplicateB" ? "2024-02-02T04:05:06.000Z"
            : "2024-02-03T04:05:06.000Z",
        position: recordId === "recDistinct" ? "Professor" : "Assistant Professor",
        type: [recordId === "recDistinct" ? "Professor" : "Assistant Professor"],
        university: source.slug === "2022" ? "" : `Example University ${source.slug}`,
        school: source.slug === "2022" ? `Example University ${source.slug}` : "",
        url: `https://jobs.example.edu/${source.slug}/${index}`,
      });
    }),
  }));
  const jobs = snapshots.flatMap((snapshot) => {
    const assistantIds = snapshot.rows.filter((row) => row.recordId !== "recDistinct").map((row) => row.recordId);
    const assistant = {
      season: snapshot.slug,
      university: `Example University ${snapshot.slug}`,
      position: "Assistant Professor",
      schoolDepartment: "School of Business",
      types: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      region: "North America",
      deadline: "2024-12-01",
      canonicalUrl: `https://jobs.example.edu/${snapshot.slug}/assistant`,
      createdAt: "2024-02-03T04:05:06.000Z",
      metadata: {},
      fingerprint: JSON.stringify([snapshot.slug, "assistant"]),
      recordIds: assistantIds,
    };
    if (snapshot.slug !== "2024") return [assistant];
    return [assistant, {
      ...assistant,
      position: "Professor",
      types: ["Professor"],
      canonicalUrl: "https://jobs.example.edu/2024/professor",
      fingerprint: JSON.stringify(["2024", "professor"]),
      recordIds: ["recDistinct"],
    }];
  });
  return {
    manifest: {
      manifestSha256,
      mappingVersion: 2,
      acquiredAt: "2026-07-10T12:00:00.000Z",
      snapshots: snapshots.map(({ slug, sharedViewUrl, applicationId, tableId, viewId, rows }) => ({
        slug,
        filename: `${slug}.json`,
        sha256: "b".repeat(64),
        count: rows.length,
        sharedViewUrl,
        applicationId,
        tableId,
        viewId,
      })),
    },
    seasons: sources.map(({ slug, label }) => ({ slug, label })),
    maintainers: sources.map(({ slug }) => ({ season: slug, name: `Maintainer ${slug}`, affiliation: "", url: `https://maintainers.example/${slug}`, displayOrder: 1 })),
    universities: sources.map(({ slug }) => ({ name: `Example University ${slug}`, key: `example university ${slug}`, region: "North America" })),
    aliases: [{ university: "Example University 2024", name: "EXAMPLE UNIVERSITY 2024" }],
    jobs,
    provenance: snapshots.flatMap((snapshot) => snapshot.rows.map((row) => ({
      recordId: row.recordId,
      season: snapshot.slug,
      jobFingerprint: jobs.find((job) => job.recordIds.includes(row.recordId)).fingerprint,
      createdAt: row.createdTime,
    }))),
    snapshots,
    report: {
      seasons: sources.map(({ slug }) => ({ slug, sourceRecords: expectedHistoryCounts[slug], jobs: slug === "2024" ? 2 : 1, provenance: expectedHistoryCounts[slug] })),
      coalesced: [{ season: "2024", recordIds: ["recDuplicateA", "recDuplicateB"] }],
      sharedUrls: [],
      overrides: [],
      unresolved: [],
    },
  };
};

const canonicalDatabasePlan = buildDatabasePlan();
const databasePlan = () => structuredClone(canonicalDatabasePlan);

const protectedState = (suffix = "before") => [
  { name: "administrators", row_count: 1, row_sha256: `administrators-${suffix}` },
  { name: "users", row_count: 1, row_sha256: `users-${suffix}` },
  { name: "sessions", row_count: 2, row_sha256: `sessions-${suffix}` },
  { name: "applications", row_count: 3, row_sha256: `applications-${suffix}` },
  { name: "season_2026", row_count: 1, row_sha256: `season-${suffix}` },
  { name: "season_2026_maintainers", row_count: 1, row_sha256: `maintainers-${suffix}` },
  { name: "preexisting_jobs", row_count: 5, row_sha256: `jobs-${suffix}` },
];

const defaultResponses = ({ inserted = 1, accounting = {} } = {}) => ({
  migration: [[{
    version: "0003",
    name: "airtable_history_import",
    checksum: "9926d15ba198f8dee7a9c5c3f07e4200c7e8b72933b8bfd4affd1675ded821a7",
  }]],
  protected_state: [protectedState("stable"), protectedState("stable")],
  seasons: [[{ inserted_count: inserted ? 4 : 0 }]],
  maintainers: [[{ inserted_count: inserted ? 4 : 0 }]],
  universities: [[{ inserted_count: inserted }]],
  university_regions: [[]],
  aliases: [[{ inserted_count: inserted }]],
  batches: [[{ inserted_count: inserted ? 4 : 0 }]],
  jobs: [[...canonicalDatabasePlan.jobs.map((job, index) => ({
    fingerprint: job.fingerprint,
    job_id: `job-${index}`,
    inserted: Boolean(inserted),
  }))]],
  provenance: [[{ inserted_count: inserted ? 1858 : 0 }]],
  accounting: [[{
    expected_jobs: 5,
    actual_jobs: 5,
    expected_provenance: 1858,
    actual_provenance: 1858,
    expected_distinct_source_ids: 1858,
    actual_distinct_source_ids: 1858,
    invalid_jobs: 0,
    multiply_mapped_records: 0,
    ...accounting,
  }]],
  alias_collision: [[]],
  reconcile: [[]],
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
      jobs: 5,
      provenance: 1858,
    });
    expect(JSON.stringify(report)).not.toContain("password_hash");
    expect(JSON.stringify(report)).not.toContain("token_hash");
    const protectedQuery = database.events.find(({ marker }) => marker === "protected_state").query;
    expect(protectedQuery).toContain("'administrators'");
    expect(protectedQuery).toContain("where role='admin'");
    expect(protectedQuery).toContain("to_jsonb(users)");
    expect(protectedQuery).toContain("to_jsonb(sessions)");
  });

  it("maps exact duplicate records to one job and inserts one provenance row per source record", async () => {
    const plan = databasePlan();
    const database = recordingSql(defaultResponses());

    await applyHistoryImport({
      sql: database.sql,
      plan,
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    });

    const jobs = JSON.parse(database.events.find(({ marker }) => marker === "jobs").parameters[0]);
    const provenance = JSON.parse(database.events.find(({ marker }) => marker === "provenance").parameters[0]);
    const batches = JSON.parse(database.events.find(({ marker }) => marker === "batches").parameters[0]);
    expect(batches).toHaveLength(4);
    expect(batches.map((batch) => batch.sourceFile)).toEqual(["2022.json", "2023.json", "2024.json", "2025.json"]);
    expect(batches[0]).toMatchObject({
      sharedViewUrl: sources[0].sharedViewUrl,
      applicationId: sources[0].applicationId,
      tableId: sources[0].tableId,
      viewId: sources[0].viewId,
      manifestSha256,
    });
    expect(batches.every((batch) => !Object.hasOwn(batch, "sourceId"))).toBe(true);
    expect(database.events.find(({ marker }) => marker === "batches").query).toContain("\"sourceFile\"");
    expect(database.events.find(({ marker }) => marker === "jobs").query).toContain("\"jobTypes\"");
    expect(database.events.find(({ marker }) => marker === "provenance").query).toContain("\"sourceRecordId\"");
    const jobReconcile = database.events.find(({ marker }) => marker === "reconcile_job_fields");
    const reconciliationPayload = JSON.parse(jobReconcile.parameters[0]);
    expect(reconciliationPayload.every((job) => Array.isArray(job.types) && !Object.hasOwn(job, "jobTypes"))).toBe(true);
    expect(jobReconcile.query).toContain("\"types\" jsonb");
    expect(database.events.find(({ marker }) => marker === "universities").query)
      .toContain("substring(md5(name),1,8),'','','','',region");
    const aliases = JSON.parse(database.events.find(({ marker }) => marker === "aliases").parameters[0]);
    expect(aliases).toContainEqual({ university: "Example University 2024", name: "EXAMPLE UNIVERSITY 2024" });
    const aliasInsert = database.events.find(({ marker }) => marker === "aliases").query;
    expect(aliasInsert).toContain("input.name<>universities.name");
    expect(aliasInsert).not.toContain("lower(input.name)<>lower(input.university)");
    const aliasReconcile = database.events.find(({ marker }) => marker === "reconcile_alias_fields").query;
    expect(aliasReconcile).toContain("lower(aliases.alias) in(select name from expected)");
    expect(aliasReconcile).toContain("select * from expected except select * from actual");
    expect(aliasReconcile).not.toContain("select * from actual except select * from expected");
    const reconcile = database.events.find(({ marker }) => marker === "reconcile").query;
    expect(reconcile).not.toMatch(/\), select kind,detail/u);
    expect(reconcile).toMatch(/\) select kind,detail/u);
    for (const marker of ["aliases", "jobs", "reconcile_job_fields", "reconcile_alias_fields"]) {
      expect(database.events.find((event) => event.marker === marker).query)
        .toContain("union select current.id,current.name from university_aliases aliases");
    }
    expect(jobs).toHaveLength(5);
    const expectedAssistant = plan.jobs.find((job) => job.season === "2024" && job.position === "Assistant Professor");
    expect(jobs.find((job) => job.fingerprint === expectedAssistant.fingerprint)).toMatchObject({
      jobTypes: ["Assistant Professor"],
      legacyRecordId: "recDuplicateB",
      createdAt: "2024-02-02T04:05:06.000Z",
    });
    const seasonsPayload = JSON.parse(database.events.find(({ marker }) => marker === "seasons").parameters[0]);
    expect(seasonsPayload.every((season) => season.archiveNote === "Imported from public Airtable history snapshot captured 2026-07-10.")).toBe(true);
    const maintainersPayload = JSON.parse(database.events.find(({ marker }) => marker === "maintainers").parameters[0]);
    expect(maintainersPayload[0]).toMatchObject({
      affiliation: "",
      url: "https://maintainers.example/2022",
      displayOrder: 1,
    });
    expect(database.events.find(({ marker }) => marker === "maintainers").query)
      .toContain("affiliation,url,\"displayOrder\"");
    expect(provenance).toHaveLength(1858);
    expect(provenance.filter((row) => row.jobFingerprint === expectedAssistant.fingerprint).map((row) => row.sourceRecordId)).toEqual(expect.arrayContaining([
      "recDuplicateA", "recDuplicateB",
    ]));
    expect(provenance.every((row) => Object.keys(row.rawRow).sort().join(",") === "createdTime,deadline,position,recordId,region,school,schoolDepartment,startDate,tenureTrack,type,university,url")).toBe(true);
  });

  it("binds serialized JSON as text before PostgreSQL parses it as jsonb", async () => {
    const applyDatabase = recordingSql(defaultResponses());
    await applyHistoryImport({
      sql: applyDatabase.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    });
    const inspectDatabase = recordingSql(defaultResponses());
    await inspectHistoryImport({ sql: inspectDatabase.sql, plan: databasePlan() });

    const serializedJsonQueries = [...applyDatabase.events, ...inspectDatabase.events]
      .filter(({ parameters }) => typeof parameters?.[0] === "string" && /^[\[{]/u.test(parameters[0]));
    expect(serializedJsonQueries.length).toBeGreaterThan(0);
    for (const { query } of serializedJsonQueries) {
      expect(query).not.toMatch(/\$1::jsonb/u);
      expect(query).toContain("$1::text::jsonb");
    }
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

  it("refuses a target without an administrator, the 2026 season, or a 2026 maintainer before writing", async () => {
    for (const protectedName of ["administrators", "season_2026", "season_2026_maintainers"]) {
      const responses = defaultResponses();
      const state = protectedState("stable");
      state.find((row) => row.name === protectedName).row_count = 0;
      responses.protected_state = [state];
      const database = recordingSql(responses);

      await expect(applyHistoryImport({
        sql: database.sql,
        plan: databasePlan(),
        expectedManifestSha256: manifestSha256,
        confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
      })).rejects.toThrow("Production target prerequisite failed");
      expect(database.events.map(({ marker }) => marker)).not.toContain("seasons");
      expect(database.rolledBack).toBe(true);
      expect(database.committed).toBe(false);
    }
  });

  it("rolls back before aliases and jobs when an existing university has a conflicting region", async () => {
    const conflict = defaultResponses();
    conflict.university_regions = [[{
      name: "Example University 2024",
      expected_region: "North America",
      current_region: "Europe",
    }]];
    const database = recordingSql(conflict);

    await expect(applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    })).rejects.toThrow("University region conflicts");
    const markers = database.events.map(({ marker }) => marker);
    expect(markers).toContain("university_regions");
    expect(markers).not.toContain("aliases");
    expect(markers).not.toContain("jobs");
    expect(database.rolledBack).toBe(true);
  });

  it("requires migration 0003 and inspects through a transaction client", async () => {
    const missingMigration = defaultResponses();
    missingMigration.migration = [[]];
    const database = recordingSql(missingMigration);
    await expect(inspectHistoryImport({ sql: database.sql, plan: databasePlan() })).rejects.toThrow("migration 0003");
    expect(database.rolledBack).toBe(true);
    expect(database.events.filter(({ marker }) => marker === "migration")).toHaveLength(1);
  });

  it("only reports a completed inspection after exact read-only reconciliation", async () => {
    const responses = defaultResponses();
    responses.inspect = [[{ batches: 4, jobs: 5, provenance: 1858 }]];
    const database = recordingSql(responses);

    const report = await inspectHistoryImport({ sql: database.sql, plan: databasePlan() });

    expect(report.current).toEqual({ batches: 4, jobs: 5, provenance: 1858 });
    expect(report.pending).toEqual({ batches: 0, jobs: 0, provenance: 0 });
    expect(report.reconciled).toBe(true);
    const markers = database.events.map(({ marker }) => marker);
    expect(markers).toEqual(expect.arrayContaining([
      "accounting",
      "university_resolution",
      "university_regions",
      "reconcile",
      "reconcile_job_fields",
      "reconcile_alias_fields",
    ]));
  });

  it("rejects a count-complete inspection whose exact state diverges", async () => {
    const responses = defaultResponses();
    responses.inspect = [[{ batches: 4, jobs: 5, provenance: 1858 }]];
    responses.reconcile = [[{ kind: "batch", detail: "wrong source metadata" }]];
    const database = recordingSql(responses);

    await expect(inspectHistoryImport({ sql: database.sql, plan: databasePlan() }))
      .rejects.toThrow("Import reconciliation mismatch");
    expect(database.rolledBack).toBe(true);
  });

  it("requires the expected migration name and checksum, not just version", async () => {
    const invalidMigration = defaultResponses();
    invalidMigration.migration = [[{ version: "0003", name: "wrong", checksum: "bad" }]];
    const database = recordingSql(invalidMigration);
    await expect(applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    })).rejects.toThrow("migration 0003");
    expect(database.rolledBack).toBe(true);
  });

  it("rejects canonical history-count drift before opening a transaction", async () => {
    const plan = databasePlan();
    plan.snapshots.find((snapshot) => snapshot.slug === "2022").rows.pop();
    plan.manifest.snapshots.find((snapshot) => snapshot.slug === "2022").count -= 1;
    const database = recordingSql();
    await expect(applyHistoryImport({
      sql: database.sql,
      plan,
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    })).rejects.toThrow("expected 43 records");
    expect(database.transactionCount).toBe(0);
  });

  it("rolls back when exact reconciliation finds divergent season, job, or provenance state", async () => {
    for (const kind of ["season", "job", "provenance"]) {
      const divergent = defaultResponses();
      divergent.reconcile = [[{ kind, detail: `divergent ${kind}` }]];
      const database = recordingSql(divergent);
      await expect(applyHistoryImport({
        sql: database.sql,
        plan: databasePlan(),
        expectedManifestSha256: manifestSha256,
        confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
      })).rejects.toThrow("Import reconciliation mismatch");
      expect(database.rolledBack).toBe(true);
      expect(database.committed).toBe(false);
    }
  });

  it("rolls back before alias writes when a desired alias matches another university", async () => {
    const collision = defaultResponses();
    collision.alias_collision = [[{ alias: "EXAMPLE UNIVERSITY 2024", intended_university_id: "university-a", matched_university_id: "university-b" }]];
    const database = recordingSql(collision);
    await expect(applyHistoryImport({
      sql: database.sql,
      plan: databasePlan(),
      expectedManifestSha256: manifestSha256,
      confirmation: "IMPORT_VERIFIED_AIRTABLE_HISTORY",
    })).rejects.toThrow("Desired alias conflicts");
    expect(database.events.map(({ marker }) => marker)).toContain("alias_collision");
    expect(database.events.map(({ marker }) => marker)).not.toContain("aliases");
    expect(database.rolledBack).toBe(true);
    expect(database.committed).toBe(false);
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

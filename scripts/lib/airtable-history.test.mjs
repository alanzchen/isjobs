import { describe, expect, it } from "vitest";

import {
  expectedHistoryCounts,
  historicalJobFingerprint,
  historySources,
  mapJobTypes,
  normalizeHistorySnapshots,
  normalizeInstitutionName,
} from "./airtable-history.mjs";

const sourceRow = (recordId, season, fields = {}) => ({
  recordId,
  createdTime: "2024-02-03T04:05:06.000Z",
  season,
  Position: "Assistant Professor",
  University: "Santa Clara University",
  "School & Department": "Leavey School of Business",
  Type: "Assistant Professor",
  "Tenure Track": "Tenure-track",
  Region: "North America",
  Deadline: "2024-12-01",
  URL: "https://jobs.example.edu/opening",
  ...fields,
});

const snapshots = (rows) => Object.entries(expectedHistoryCounts).map(([slug, count]) => {
  const sourceRows = rows.filter((row) => row.season === slug);
  const fillerRows = Array.from({ length: count - sourceRows.length }, (_, index) => sourceRow(
    `recFiller${slug}${index}`,
    slug,
    {
      Position: `Filler position ${slug}-${index}`,
      University: `Filler University ${slug}-${index}`,
      ...(slug === "2022" ? { School: `Filler University ${slug}-${index}` } : {}),
      Type: "Other",
      URL: `https://jobs.example.edu/${slug}/${index}`,
    },
  ));
  return { slug, rows: [...sourceRows, ...fillerRows] };
});

describe("Airtable history source configuration", () => {
  it("uses the exact public source seasons and expected row counts", () => {
    expect(expectedHistoryCounts).toEqual({ "2022": 43, "2023": 620, "2024": 612, "2025": 583 });
    expect(historySources).toEqual([
      { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on" },
      { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on" },
      { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on" },
      { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on" },
    ]);
  });
});

describe("Airtable history normalization", () => {
  it("normalizes institution whitespace and retains distinct source spellings as aliases", () => {
    expect(normalizeInstitutionName("  Santa   Clara University ")).toBe("Santa Clara University");

    const plan = normalizeHistorySnapshots({
      snapshots: snapshots([
        sourceRow("recOne", "2024", { University: "  Santa   Clara University " }),
        sourceRow("recTwo", "2024", { University: "SANTA CLARA UNIVERSITY", URL: "https://jobs.example.edu/two" }),
      ]),
      overrides: { records: {}, institutions: {} },
    });

    expect(plan.universities.find((university) => university.name === "Santa Clara University")).toBeDefined();
    expect(plan.aliases.filter((alias) => alias.university === "Santa Clara University").map((alias) => alias.name)).toEqual(["SANTA CLARA UNIVERSITY"]);
  });

  it("maps position, tenure-track, and region enums including one Open Rank job", () => {
    expect(mapJobTypes(["Open Rank"])).toEqual(["Assistant Professor", "Associate Professor", "Professor"]);
    expect(mapJobTypes(["Teaching Position"])).toEqual(["Teaching Faculty"]);
    expect(mapJobTypes(["Professor", "Open Rank", "Teaching Position", "Professor"])).toEqual([
      "Assistant Professor",
      "Associate Professor",
      "Professor",
      "Teaching Faculty",
    ]);

    const plan = normalizeHistorySnapshots({
      snapshots: snapshots([
        sourceRow("recOpen", "2025", { Position: "Open Rank", Type: ["Open Rank"], "Tenure Track": "Non-tenure-track", Region: "Europe" }),
      ]),
      overrides: { records: {}, institutions: {} },
    });

    const openRankJobs = plan.jobs.filter((job) => job.recordIds.includes("recOpen"));
    expect(openRankJobs).toHaveLength(1);
    expect(openRankJobs[0]).toMatchObject({
      types: ["Assistant Professor", "Associate Professor", "Professor"],
      tenureTrack: "non_tenure_track",
      region: "Europe",
    });
    const openRankProvenance = plan.provenance.find((row) => row.recordId === "recOpen");
    expect(openRankProvenance).toMatchObject({ jobFingerprint: openRankJobs[0].fingerprint });
    expect(openRankProvenance).not.toHaveProperty("jobFingerprints");
  });

  it("uses the 2022 School field as the institution and leaves department blank", () => {
    const plan = normalizeHistorySnapshots({
      snapshots: snapshots([
        sourceRow("rec2022", "2022", {
          University: undefined,
          School: "  Example   University ",
          "School & Department": undefined,
          "Start date": "2022-08-15",
        }),
      ]),
      overrides: { records: {}, institutions: {} },
    });

    expect(plan.universities.find((university) => university.name === "Example University")).toBeDefined();
    expect(plan.jobs.find((job) => job.recordIds.includes("rec2022"))).toMatchObject({ schoolDepartment: "", metadata: { startDate: "2022-08-15" } });
  });

  it("rejects creator metadata and required field omissions", () => {
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots([sourceRow("recCreator", "2024", { "Created By": "someone@example.com" })]),
      overrides: { records: {}, institutions: {} },
    })).toThrow("Created By");
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots([sourceRow("recMissing", "2024", { URL: "" })]),
      overrides: { records: {}, institutions: {} },
    })).toThrow("recMissing: URL is required");
  });

  it("coalesces only exact same-season identities while retaining all provenance", () => {
    const rows = [
      sourceRow("recDuplicateA", "2024"),
      sourceRow("recDuplicateB", "2024"),
      sourceRow("recSameUrlDifferentJob", "2024", { Position: "Professor", Type: "Professor" }),
      sourceRow("recCrossSeason", "2025"),
    ];
    const plan = normalizeHistorySnapshots({ snapshots: snapshots(rows), overrides: { records: {}, institutions: {} } });

    expect(plan.provenance).toHaveLength(1858);
    expect(plan.provenance.filter((row) => rows.some((sourceRow) => sourceRow.recordId === row.recordId)).map((row) => row.recordId).sort()).toEqual(rows.map((row) => row.recordId).sort());
    expect(plan.provenance.every((row) => typeof row.jobFingerprint === "string" && !Object.hasOwn(row, "jobFingerprints"))).toBe(true);
    expect(plan.provenance.every((row) => plan.jobs.filter((job) => job.fingerprint === row.jobFingerprint).length === 1)).toBe(true);
    expect(plan.jobs.filter((job) => job.canonicalUrl === "https://jobs.example.edu/opening")).toHaveLength(3);
    const duplicateFingerprint = plan.jobs.find((job) => job.recordIds.includes("recDuplicateA")).fingerprint;
    expect(plan.provenance.filter((row) => ["recDuplicateA", "recDuplicateB"].includes(row.recordId)).map((row) => row.jobFingerprint)).toEqual([
      duplicateFingerprint,
      duplicateFingerprint,
    ]);
    expect(plan.report.coalesced).toEqual([{ recordIds: ["recDuplicateA", "recDuplicateB"], season: "2024" }]);
    expect(plan.report.unresolved).toEqual([]);
  });

  it("uses complete normalized identity for deterministic fingerprints", () => {
    const first = normalizeHistorySnapshots({
      snapshots: snapshots([sourceRow("recFingerprint", "2024", { URL: " HTTPS://JOBS.EXAMPLE.EDU/opening/ " })]),
      overrides: { records: {}, institutions: {} },
    }).jobs.find((job) => job.recordIds.includes("recFingerprint"));
    const second = { ...first, types: ["Professor"] };

    expect(first.canonicalUrl).toBe("https://jobs.example.edu/opening");
    expect(first.types).toEqual(["Assistant Professor"]);
    expect(historicalJobFingerprint(first)).not.toBe(historicalJobFingerprint(second));
  });

  it("rejects a duplicate Airtable recordId globally across snapshots", () => {
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots([
        sourceRow("recGlobalDuplicate", "2024"),
        sourceRow("recGlobalDuplicate", "2025"),
      ]),
      overrides: { records: {}, institutions: {} },
    })).toThrow("duplicate Airtable recordId recGlobalDuplicate");
  });

  it("rejects count drift for every source and a non-1858 total", () => {
    for (const [slug, expectedCount] of Object.entries(expectedHistoryCounts)) {
      const driftedSnapshots = snapshots([]);
      driftedSnapshots.find((snapshot) => snapshot.slug === slug).rows.pop();

      expect(() => normalizeHistorySnapshots({
        snapshots: driftedSnapshots,
        overrides: { records: {}, institutions: {} },
      })).toThrow(`${slug}: expected ${expectedCount} records, received ${expectedCount - 1}`);
      expect(() => normalizeHistorySnapshots({
        snapshots: driftedSnapshots,
        overrides: { records: {}, institutions: {} },
      })).toThrow("expected 1858 records total, received 1857");
    }
  });
});

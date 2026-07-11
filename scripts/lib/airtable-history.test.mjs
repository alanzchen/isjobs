import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  expectedHistoryCounts,
  historicalJobFingerprint,
  historySources,
  mapJobTypes,
  normalizeHistorySnapshots,
  normalizeInstitutionName,
} from "./airtable-history.mjs";

const reviewedOverrides = JSON.parse(readFileSync(resolve("scripts/data/airtable-history-overrides.json"), "utf8"));

const expectedRecordOverrides = {
  recTRyVbwiELXuZuJ: { university: "BITS School of Management (BITSoM)" },
  recNV08GOUfXK7vX5: { university: "Massachusetts Institute of Technology", url: "https://get.isjobs.xyz/Database-23-24" },
  rec4ZrisOSOXDdlXv: { url: "https://careers.hprod.onehcm.usg.edu/psc/careers/CAREERS/HRMS/c/HRS_HRAM_FL.HRS_CG_SEARCH_FL.GBL?Page=HRS_APP_JBPST_FL&Action=U&FOCUS=Applicant&SiteId=36000&JobOpeningId=269470&PostingSeq=1" },
  recOSfekdCmYCqCww: { url: "https://utah.peopleadmin.com/postings/156092" },
  rechfp7QFhJd26ipI: { url: "https://connect.informs.org/discussion/wharton-postdoc-position-2" },
  recXtRa5eyZsmeKxi: { url: "https://apply.interfolio.com/172271" },
  recbM1Vf4VTPnvvxe: { url: "https://www.jinhakpro.com/recruit/29792" },
  recwRgI4jCihxnUn0: { url: "https://careers.hprod.onehcm.usg.edu/psc/careers/CAREERS/HRMS/c/HRS_HRAM_FL.HRS_CG_SEARCH_FL.GBL?Page=HRS_APP_JBPST_FL&Action=U&FOCUS=Applicant&SiteId=43000&JobOpeningId=285811&PostingSeq=1" },
  recKwTsOFtC3jJJHM: { url: "https://www.facultyaffairs.ethz.ch" },
  rec6kSR7zAZftiGJT: { url: "https://get.isjobs.xyz/Database-23-24" },
  recEYzS4hDI6uokcz: { url: "https://get.isjobs.xyz/Database-23-24" },
  recDm1vc9vPUpkqSG: { url: "https://get.isjobs.xyz/Database-23-24" },
  recqwncXVcCrMDle8: { url: "https://get.isjobs.xyz/Database-23-24" },
  rec537qFEUTcnLYU3: { url: "https://get.isjobs.xyz/Database-23-24" },
  receHDtR9FK5wVTNg: { url: "https://get.isjobs.xyz/Database-23-24" },
  rec74Du6QnhBEFBNF: { url: "https://get.isjobs.xyz/Database-23-24" },
  recGclI77HNaL7IxJ: { url: "https://get.isjobs.xyz/Database-24-25" },
  recixEGuNhWOBy6hd: { url: "https://get.isjobs.xyz/Database-24-25" },
  rechvUgwnvxI80gul: { url: "https://get.isjobs.xyz/Database-24-25" },
  recoGIrnwEDvOUvHe: { url: "https://get.isjobs.xyz/Database-25-26" },
  recYR6pRq7pXqd0xF: { url: "https://get.isjobs.xyz/Database-25-26" },
  recYmHbq2etZwd1pW: { url: "https://get.isjobs.xyz/Database-25-26" },
  recX7BUNvLr3au7xB: { url: "https://get.isjobs.xyz/Database-24-25" },
  rec5gt1UNXgGh3QaP: { region: "Middle East" },
  recqWqBn2z4TEQ40i: { region: "Middle East" },
  recaEBA8drXVr6T8p: { region: "Oceania" },
  recbFhlFc0PYACWON: { region: "Oceania" },
  recJ8rdpaNrvpqucj: { region: "Middle East" },
  recjvUVR9f6oikwOY: { region: "Middle East" },
  recy8CL8tghKSL2J3: { region: "Middle East" },
  recsqC5cI0teZhXlV: { region: "Middle East" },
  recy5SiF84YCYjXKZ: { region: "Oceania" },
  recRu2wVqUjECriXs: { region: "Oceania" },
  rec03h8emOi310sw0: { university: "Carnegie Mellon University in Qatar", region: "Middle East" },
  recuvtEPizXZXR2nN: { region: "Europe" },
  recyzbUWNU1MISO5L: { region: "Oceania" },
  rec7G8evmdR8uk4qf: { region: "Oceania" },
  rec47BDWbCZ7HDkcQ: { region: "Oceania" },
  rec48RiwTv6kPjj9Q: { region: "Asia" },
  recfebyL9s8gzDPa1: { region: "Middle East" },
  recg2QkykCBZ9degW: { region: "Middle East" },
  reccjXg2ZBeMMNij4: { region: "Middle East" },
  recp307U2MO6btvbf: { region: "Middle East" },
  recspUbK83lyhgvE4: { region: "Oceania" },
  recNeOucJWXgVxy3V: { region: "Oceania" },
  recjuWt8zGLcw2rRZ: { region: "Middle East" },
  recVao0atqdNXObiR: { region: "Africa" },
  recsdJL3hAilQyW96: { region: "Europe" },
  rechRDPm71hqlkOw6: { region: "Europe" },
  recRfCkLm8DIgs9yh: { region: "North America" },
  recUfpMqeO9RxbyhM: {
    position: "Assistant / Associate / Full Professors in Business, Economics, Social Sciences, Humanities, Arts Management, and Wine & Spirits Business",
  },
  rec20de8tK72oxfP7: {
    position: "Postdoctoral Scholar Pool – Information Systems & Analytics",
  },
};

const reviewedRecordOverrides = (...recordIds) => ({
  records: Object.fromEntries(recordIds.map((recordId) => [recordId, reviewedOverrides.records[recordId]])),
  institutions: {},
});

const archiveRow = (recordId, fields = {}) => ({
  createdTime: "2024-02-03T04:05:06.000Z",
  deadline: "2024-12-01",
  position: "Assistant Professor",
  recordId,
  region: "North America",
  school: "",
  schoolDepartment: "Leavey School of Business",
  startDate: "",
  tenureTrack: "Tenure-track",
  type: ["Assistant Professor"],
  university: "Santa Clara University",
  url: "https://jobs.example.edu/opening",
  ...fields,
});

const exactArchiveRowKeys = [
  "createdTime", "deadline", "position", "recordId", "region", "school",
  "schoolDepartment", "startDate", "tenureTrack", "type", "university", "url",
];

const snapshots = (rowsBySeason = {}) => Object.entries(expectedHistoryCounts).map(([slug, count]) => {
  const sourceRows = rowsBySeason[slug] ?? [];
  const fillerRows = Array.from({ length: count - sourceRows.length }, (_, index) => archiveRow(
    `recFiller${slug}${index}`,
    {
      position: `Filler position ${slug}-${index}`,
      university: slug === "2022" ? "" : `Filler University ${slug}-${index}`,
      school: slug === "2022" ? `Filler University ${slug}-${index}` : "",
      type: ["Other"],
      url: `https://jobs.example.edu/${slug}/${index}`,
    },
  ));
  return { slug, rows: [...sourceRows, ...fillerRows] };
});

describe("Airtable history source configuration", () => {
  it("uses the exact public source seasons and expected row counts", () => {
    expect(expectedHistoryCounts).toEqual({ "2022": 43, "2023": 620, "2024": 612, "2025": 583 });
    expect(historySources).toEqual([
      { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on", applicationId: "appGywEK5fv73jvVz", tableId: "tblawvU1429xtLcJp", viewId: "shrpQ0sicX994ayCb" },
      { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on", applicationId: "appyT2AUb4qWfC44W", tableId: "tbl2R1QbaR4mF4LSM", viewId: "shrYn086xzhZwpFlm" },
      { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on", applicationId: "appAGmoafes6vPLqp", tableId: "tbl4ElEre16wVhsef", viewId: "shrlqLhTiOYy9BUTF" },
      { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on", applicationId: "apppdcyC4WLog15Px", tableId: "tbl4ElEre16wVhsef", viewId: "shrqLLVxUzDjYRjlT" },
    ]);
  });

  it("loads every reviewed source correction exactly and applies URL, institution, region, and position overrides", () => {
    expect(reviewedOverrides).toEqual({ records: expectedRecordOverrides, institutions: {} });
    for (const override of Object.values(expectedRecordOverrides)) {
      if (override.url) expect(new URL(override.url).protocol).toMatch(/^https?:$/u);
    }

    const plan = normalizeHistorySnapshots({
      snapshots: snapshots({
        "2023": [archiveRow("recNV08GOUfXK7vX5", {
          university: "Wrong University",
          url: "Please contact the department for application instructions",
        })],
      }),
      overrides: reviewedRecordOverrides("recNV08GOUfXK7vX5"),
    });

    expect(plan.jobs.find((job) => job.recordIds.includes("recNV08GOUfXK7vX5"))).toMatchObject({
      university: "Massachusetts Institute of Technology",
      canonicalUrl: "https://get.isjobs.xyz/Database-23-24",
    });

    const corrected = normalizeHistorySnapshots({
      snapshots: snapshots({
        "2023": [
          archiveRow("rec03h8emOi310sw0", {
            university: "Carnegie Mellon University",
            region: "Asia",
            url: "http://apply.interfolio.com/133719",
          }),
          archiveRow("recM52rfInVz9llgw", {
            university: "Carnegie Mellon University in Qatar",
            region: "Middle East",
            url: "https://jobs.example.edu/cmuq",
          }),
        ],
        "2024": [archiveRow("rec20de8tK72oxfP7", {
          position: "Postdoctoral Scholar Pool - Information Systems & Analytics with an overlong parenthetical source description",
          university: "Texas State University",
          url: "https://jobs.example.edu/texas-state-postdoc",
        })],
      }),
      overrides: reviewedRecordOverrides("rec03h8emOi310sw0", "rec20de8tK72oxfP7"),
    });

    expect(corrected.jobs.find((job) => job.recordIds.includes("rec03h8emOi310sw0"))).toMatchObject({
      university: "Carnegie Mellon University in Qatar",
      region: "Middle East",
    });
    expect(corrected.universities.find((university) => university.name === "Carnegie Mellon University in Qatar")).toMatchObject({
      region: "Middle East",
    });
    expect(corrected.jobs.find((job) => job.recordIds.includes("rec20de8tK72oxfP7"))).toMatchObject({
      position: "Postdoctoral Scholar Pool – Information Systems & Analytics",
    });
    expect(corrected.report.overrides).toEqual([
      {
        kind: "record",
        recordId: "rec03h8emOi310sw0",
        fields: { university: "Carnegie Mellon University in Qatar", region: "Middle East" },
      },
      {
        kind: "record",
        recordId: "rec20de8tK72oxfP7",
        fields: { position: "Postdoctoral Scholar Pool – Information Systems & Analytics" },
      },
    ]);
  });

  it("retains known public maintainer URLs and deterministic display metadata", () => {
    const plan = normalizeHistorySnapshots({ snapshots: snapshots(), overrides: { records: {}, institutions: {} } });

    expect(plan.maintainers).toEqual([
      { season: "2022", name: "Zenan \"Alan\" Chen", url: "https://zenan.ch/", affiliation: "", displayOrder: 1 },
      { season: "2023", name: "Yihong Liu", url: "https://blog.yihong-liu.com/", affiliation: "", displayOrder: 1 },
      { season: "2023", name: "Zenan \"Alan\" Chen", url: "https://zenan.ch/", affiliation: "", displayOrder: 2 },
      { season: "2024", name: "Yihong Liu", url: "https://blog.yihong-liu.com/", affiliation: "", displayOrder: 1 },
      { season: "2024", name: "Jenny K Rhee", url: "", affiliation: "", displayOrder: 2 },
      { season: "2024", name: "Debapratim Ghosh", url: "", affiliation: "", displayOrder: 3 },
      { season: "2025", name: "Bingze Xu", url: "https://www.rhsmith.umd.edu/directory/bingze-xu", affiliation: "", displayOrder: 1 },
      { season: "2025", name: "Feiyu E", url: "", affiliation: "", displayOrder: 2 },
    ]);
  });
});

describe("Airtable history normalization", () => {
  it("rejects record overrides that do not match a captured Airtable record", () => {
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots(),
      overrides: { records: { recMissing: { region: "Europe" } }, institutions: {} },
    })).toThrow("record override recMissing does not match a snapshot record");
  });

  it("normalizes institution whitespace and retains distinct source spellings as aliases", () => {
    expect(normalizeInstitutionName("  Santa   Clara University ")).toBe("Santa Clara University");

    const plan = normalizeHistorySnapshots({
      snapshots: snapshots({
        "2024": [
          archiveRow("recOne", { university: "  Santa   Clara University " }),
          archiveRow("recTwo", { university: "SANTA CLARA UNIVERSITY", url: "https://jobs.example.edu/two" }),
        ],
      }),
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
      snapshots: snapshots({
        "2025": [archiveRow("recOpen", { position: "Open Rank", type: ["Open Rank"], tenureTrack: "Non-tenure-track", region: "Europe" })],
      }),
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
      snapshots: snapshots({
        "2022": [archiveRow("rec2022", {
          university: "",
          school: "  Example   University ",
          schoolDepartment: "",
          startDate: "2022-08-15",
        })],
      }),
      overrides: { records: {}, institutions: {} },
    });

    expect(plan.universities.find((university) => university.name === "Example University")).toBeDefined();
    expect(plan.jobs.find((job) => job.recordIds.includes("rec2022"))).toMatchObject({ schoolDepartment: "", metadata: { startDate: "2022-08-15" } });
  });

  it("normalizes exact calendar dates and rejects non-canonical or impossible dates", () => {
    const plan = normalizeHistorySnapshots({
      snapshots: snapshots({
        "2022": [archiveRow("recDates", {
          university: "",
          school: "Date University",
          deadline: "2024-02-29T00:00:00.000Z",
          startDate: "2024-08-15T00:00:00.000Z",
        })],
      }),
      overrides: { records: {}, institutions: {} },
    });
    expect(plan.jobs.find((job) => job.recordIds.includes("recDates"))).toMatchObject({
      deadline: "2024-02-29",
      metadata: { startDate: "2024-08-15" },
      createdAt: "2024-02-03T04:05:06.000Z",
    });

    for (const deadline of ["2024-02-30", "02/29/2024", "2024-02-29T12:00:00.000Z"]) {
      expect(() => normalizeHistorySnapshots({
        snapshots: snapshots({ "2024": [archiveRow("recBadDate", { deadline })] }),
        overrides: { records: {}, institutions: {} },
      })).toThrow("Deadline must be a valid calendar date");
    }
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recBadCreated", { createdTime: "2024-02-03 04:05:06Z" })] }),
      overrides: { records: {}, institutions: {} },
    })).toThrow("createdTime must be a canonical ISO timestamp");
  });

  it("uses exact sanitized archive row keys with season only in the enclosing snapshot", () => {
    const row = archiveRow("recExact");

    expect(Object.keys(row).sort()).toEqual(exactArchiveRowKeys);
    expect(row).not.toHaveProperty("season");
    expect(normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [row] }),
      overrides: { records: {}, institutions: {} },
    }).jobs.some((job) => job.recordIds.includes("recExact"))).toBe(true);
  });

  it("rejects creator metadata, additional fields, wrong type shapes, and required field omissions", () => {
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recCreator", { "Created By": "someone@example.com" })] }),
      overrides: { records: {}, institutions: {} },
    })).toThrow("Created By");
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recExtra", { unexpected: "value" })] }),
      overrides: { records: {}, institutions: {} },
    })).toThrow("recExtra: unexpected snapshot field unexpected");
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recWrongType", { type: "Assistant Professor" })] }),
      overrides: { records: {}, institutions: {} },
    })).toThrow("recWrongType: type must be a string array");
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recMissing", { url: "" })] }),
      overrides: { records: {}, institutions: {} },
    })).toThrow("recMissing: URL is required");
  });

  it("coalesces only exact same-season identities while retaining all provenance", () => {
    const rows = [
      archiveRow("recDuplicateA"),
      archiveRow("recDuplicateB"),
      archiveRow("recSameUrlDifferentJob", { position: "Professor", type: ["Professor"] }),
      archiveRow("recCrossSeason"),
    ];
    const plan = normalizeHistorySnapshots({ snapshots: snapshots({ "2024": rows.slice(0, 3), "2025": [rows[3]] }), overrides: { records: {}, institutions: {} } });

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
    expect(plan.report.sharedUrls).toEqual([{
      canonicalUrl: "https://jobs.example.edu/opening",
      jobs: [
        { season: "2024", fingerprint: expect.any(String) },
        { season: "2024", fingerprint: expect.any(String) },
        { season: "2025", fingerprint: expect.any(String) },
      ],
    }]);
    expect(plan.report.seasons).toEqual([
      { slug: "2022", sourceRecords: 43, jobs: 43, provenance: 43 },
      { slug: "2023", sourceRecords: 620, jobs: 620, provenance: 620 },
      { slug: "2024", sourceRecords: 612, jobs: 611, provenance: 612 },
      { slug: "2025", sourceRecords: 583, jobs: 583, provenance: 583 },
    ]);
    expect(plan.report.unresolved).toEqual([]);
  });

  it("uses complete normalized identity for deterministic fingerprints", () => {
    const first = normalizeHistorySnapshots({
      snapshots: snapshots({ "2024": [archiveRow("recFingerprint", { url: " HTTPS://JOBS.EXAMPLE.EDU/opening/ " })] }),
      overrides: { records: {}, institutions: {} },
    }).jobs.find((job) => job.recordIds.includes("recFingerprint"));
    const second = { ...first, types: ["Professor"] };

    expect(first.canonicalUrl).toBe("https://jobs.example.edu/opening");
    expect(first.types).toEqual(["Assistant Professor"]);
    expect(historicalJobFingerprint(first)).not.toBe(historicalJobFingerprint(second));
  });

  it("rejects a duplicate Airtable recordId globally across snapshots", () => {
    expect(() => normalizeHistorySnapshots({
      snapshots: snapshots({
        "2024": [archiveRow("recGlobalDuplicate")],
        "2025": [archiveRow("recGlobalDuplicate")],
      }),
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

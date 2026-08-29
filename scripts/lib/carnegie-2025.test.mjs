import { describe, expect, it } from "vitest";

import {
  CARNEGIE_2025_DATA_HEADER,
  createCarnegiePreparation,
  createReviewCandidateManifest,
  matchUniversitiesToCarnegie,
  normalizeUniversityInput,
  renderCarnegieMigrationSql,
  validateCarnegieWorkbook,
  validateReviewedMappings,
} from "./carnegie-2025.mjs";

const researchLabels = {
  "-2": "No research designation",
  1: "Research 1: Very High Spending and Doctorate Production",
  2: "Research 2: High Spending and Doctorate Production",
  3: "Research Colleges and Universities",
};

const institutionalLabels = [
  "Mixed Associate Large",
  "Mixed Associate Medium",
  "Mixed Associate Small",
  "Mixed Associate/Baccalaureate",
  "Mixed Baccalaureate",
  "Mixed Undergraduate/Graduate-Doctorate Large",
  "Mixed Undergraduate/Graduate-Doctorate Medium",
  "Mixed Undergraduate/Graduate-Doctorate Small",
  "Mixed Undergraduate/Graduate-Master's Large/Medium",
  "Mixed Undergraduate/Graduate-Master's Small",
  "Professions-focused Associate Large/Medium",
  "Professions-focused Associate Small",
  "Professions-focused Associate/Baccalaureate",
  "Professions-focused Baccalaureate Medium",
  "Professions-focused Baccalaureate Small",
  "Professions-focused Undergraduate/Graduate-Doctorate Large",
  "Professions-focused Undergraduate/Graduate-Doctorate Medium",
  "Professions-focused Undergraduate/Graduate-Doctorate Small",
  "Professions-focused Undergraduate/Graduate-Master's Large/Medium",
  "Professions-focused Undergraduate/Graduate-Master's Small",
  "Special Focus: Applied and Career Studies",
  "Special Focus: Arts and Sciences",
  "Special Focus: Arts, Music, and Design",
  "Special Focus: Business",
  "Special Focus: Graduate Studies",
  "Special Focus: Law",
  "Special Focus: Medical Schools and Centers",
  "Special Focus: Nursing",
  "Special Focus: Other Health Professions",
  "Special Focus: Technology, Engineering, and Sciences",
  "Special Focus: Theological Studies",
];

describe("Carnegie 2025 preparation", () => {
  it("validates the frozen layout and normalizes only the four official research codes", () => {
    const fixtures = [
      institution("100001", "Research One University", "Austin", "Texas", 1, 1),
      institution("100002", "Research Two University", "Boston", "Massachusetts", 2, 2),
      institution("100003", "Research College", "Denver", "Colorado", 3, 3),
      institution("100004", "Teaching Example", "Madison", "Wisconsin", -2, 4),
    ];
    const institutions = validateCarnegieWorkbook(workbook(fixtures));

    expect(institutions.map(({ researchCode }) => researchCode)).toEqual([
      "R1",
      "R2",
      "RCU",
      "-2",
    ]);
    expect(institutions[3]).toMatchObject({
      researchCode: "-2",
      researchLabel: "No research designation",
    });
  });

  it("rejects source drift, duplicate UNITIDs, and unknown research values", () => {
    const base = workbook([
      institution("100001", "First University", "Austin", "Texas", 1, 1),
      institution("100002", "Second University", "Boston", "Massachusetts", 2, 2),
    ]);
    const changedHeader = structuredClone(base);
    changedHeader.sheets.data[0][0] = "changed_unitid";
    expect(() => validateCarnegieWorkbook(changedHeader)).toThrow(
      "data sheet header changed",
    );

    const duplicate = structuredClone(base);
    duplicate.sheets.data[2][0] = 100001;
    expect(() => validateCarnegieWorkbook(duplicate)).toThrow(
      "UNITID 100001 is duplicated",
    );

    const unknownResearch = structuredClone(base);
    unknownResearch.sheets.data[1][8] = 4;
    unknownResearch.sheets.data[1][9] = "Invented designation";
    expect(() => validateCarnegieWorkbook(unknownResearch)).toThrow(
      "research classification is invalid",
    );
  });

  it("uses identifiers and reviewed mappings before exact name plus location", () => {
    const parsed = validateCarnegieWorkbook(workbook([
      institution("100001", "Identifier Target", "Austin", "Texas", 1, 1),
      institution("100002", "Reviewed University", "Boston", "Massachusetts", 2, 2),
      institution("100003", "Location University", "Denver", "Colorado", 3, 3),
      institution("100004", "Name Only University", "Madison", "Wisconsin", -2, 4),
      institution("100005", "Outside University", "Miami", "Florida", 1, 5),
    ]));
    const universities = normalizeUniversityInput({
      universities: [
        { canonicalName: "Renamed Identifier Target", ipedsUnitId: "100001" },
        { canonicalName: "Reviewed University" },
        {
          canonicalName: "Location University",
          city: "  DENVER ",
          stateProvince: "CO",
          country: "United States",
        },
        { canonicalName: "Name Only University" },
        { canonicalName: "Outside University", country: "Canada" },
        { canonicalName: "Fuzzy Univ" },
      ],
    });
    const reviewedMappings = validateReviewedMappings({
      schemaVersion: 1,
      editionYear: 2025,
      mappings: [{
        canonicalName: "Reviewed University",
        unitId: "100002",
        reason: "exact_normalized_name_unique",
      }],
    }, universities, parsed);

    const result = matchUniversitiesToCarnegie({
      universities,
      institutions: parsed,
      reviewedMappings,
    });

    expect(result.matches.map(({ canonicalName, matchMethod }) => [canonicalName, matchMethod])).toEqual([
      ["Location University", "exact_name_location"],
      ["Renamed Identifier Target", "existing_identifier"],
      ["Reviewed University", "reviewed_mapping"],
    ]);
    expect(result.reviewCandidates).toEqual([
      expect.objectContaining({
        canonicalName: "Name Only University",
        reason: "exact_name_requires_review",
      }),
    ]);
    expect(result.unmatched).toEqual([
      { canonicalName: "Fuzzy Univ", reason: "no_exact_normalized_name" },
      { canonicalName: "Outside University", reason: "outside_united_states" },
    ]);
  });

  it("requires independently reviewed location disambiguation for duplicate names", () => {
    const parsed = validateCarnegieWorkbook(workbook([
      institution("100001", "Bethel University", "Mishawaka", "Indiana", -2, 1),
      institution("100002", "Bethel University", "Saint Paul", "Minnesota", -2, 2),
      institution("100003", "Bethel University", "McKenzie", "Tennessee", -2, 3),
    ]));
    const universities = normalizeUniversityInput({
      universities: [{ canonicalName: "Bethel University" }],
    });
    const ambiguousMapping = {
      schemaVersion: 1,
      editionYear: 2025,
      mappings: [{
        canonicalName: "Bethel University",
        unitId: "100002",
        reason: "exact_normalized_name_unique",
      }],
    };

    expect(() => validateReviewedMappings(
      ambiguousMapping,
      universities,
      parsed,
    )).toThrow("ambiguous and requires officialCity plus officialState");

    const reviewed = validateReviewedMappings({
      ...ambiguousMapping,
      mappings: [{
        ...ambiguousMapping.mappings[0],
        reason: "independently reviewed Minnesota campus",
        officialCity: "Saint Paul",
        officialState: "MN",
      }],
    }, universities, parsed);
    expect(reviewed.get("Bethel University")).toMatchObject({
      unitId: "100002",
      officialCity: "Saint Paul",
      officialState: "MN",
    });

    const withoutReview = matchUniversitiesToCarnegie({
      universities,
      institutions: parsed,
      reviewedMappings: new Map(),
    });
    expect(withoutReview.ambiguous).toEqual([
      expect.objectContaining({
        canonicalName: "Bethel University",
        reason: "ambiguous_exact_name",
        candidates: expect.arrayContaining([
          expect.objectContaining({ unitId: "100001" }),
          expect.objectContaining({ unitId: "100002" }),
          expect.objectContaining({ unitId: "100003" }),
        ]),
      }),
    ]);
  });

  it("does not let a reviewed UNITID turn a fuzzy name into a mapping", () => {
    const parsed = validateCarnegieWorkbook(workbook([
      institution("100001", "Exact University", "Austin", "Texas", 1, 1),
    ]));
    const universities = normalizeUniversityInput({
      universities: [{ canonicalName: "Exact Univ" }],
    });

    expect(() => validateReviewedMappings({
      schemaVersion: 1,
      editionYear: 2025,
      mappings: [{
        canonicalName: "Exact Univ",
        unitId: "100001",
        reason: "manual alias guess",
      }],
    }, universities, parsed)).toThrow(
      "must preserve an exact normalized Carnegie name",
    );
  });

  it("deduplicates linked public-job university input without retaining UUIDs", () => {
    const universities = normalizeUniversityInput({
      jobs: [
        { university: "Example University", universityId: "550e8400-e29b-41d4-a716-446655440001" },
        { university: "Example University", universityId: "550e8400-e29b-41d4-a716-446655440001" },
        { university: "Unlinked University", universityId: null },
      ],
    });

    expect(universities).toEqual([{
      canonicalName: "Example University",
      city: "",
      stateProvince: "",
      country: "",
      ipedsUnitId: "",
    }]);
    expect(JSON.stringify(universities)).not.toContain("550e8400");
  });

  it("renders baseline-safe exact-name SQL with conflict checks and source attribution", () => {
    const exactWorkbook = workbook([
      institution("100001", "Exact University", "Austin", "Texas", 1, 1),
    ]);
    const parsed = validateCarnegieWorkbook(exactWorkbook);
    const universities = normalizeUniversityInput({
      universities: [{
        canonicalName: "Exact University",
        city: "Austin",
        stateProvince: "TX",
      }],
    });
    const source = exactWorkbook.source;
    const preparation = createCarnegiePreparation({
      source,
      universities,
      institutions: parsed,
      reviewedMappings: new Map(),
    });
    const sql = renderCarnegieMigrationSql(preparation.migrationInput);
    const reviewManifest = createReviewCandidateManifest(preparation);

    expect(sql).toContain("'ipeds_unitid'");
    expect(sql).toContain("research_code in ('R1', 'R2', 'RCU', '-2')");
    expect(sql).toContain("universities.name = reviewed.canonical_name");
    expect(sql).toContain('"canonical_name":"Exact University"');
    expect(sql).not.toContain('"canonicalName"');
    expect(sql).toContain("Existing IPEDS UNITID conflicts");
    expect(sql).toContain("Existing 2025 Carnegie classification conflicts");
    expect(sql).toContain("existing.import_batch_id is distinct from source_batch.id");
    expect(sql).not.toContain("expected university");
    expect(sql).not.toContain("550e8400");
    expect(sql).toContain("CC BY-NC-SA 4.0");
    expect(sql).toContain("Carnegie-derived classification rows from the 2025 Public Data File");
    expect(reviewManifest).toMatchObject({
      status: "requires_review",
      candidates: [],
      ambiguous: [],
    });
  });
});

function workbook(institutions) {
  const source = {
    schemaVersion: 1,
    editionYear: 2025,
    sourceName: "carnegie_classifications",
    sourceFile: "2025-Public-Data-File.xlsx",
    sourceUrl: "https://example.test/carnegie-source",
    workbookUrl: "https://example.test/carnegie.xlsx",
    publishedOn: "2025-10-10",
    retrievedOn: "2026-08-29",
    sha256: "0".repeat(64),
    license: "CC BY-NC-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
    expectedSheets: ["README", "data", "labels", "values"],
    expectedDataRowCount: institutions.length + 1,
  };
  const labels = [
    ["Variable name", "Description", "Source"],
    ...CARNEGIE_2025_DATA_HEADER.map((name) => [name, `${name} description`, "Synthetic test source"]),
  ];
  const values = [
    ["Variable", "Value", "Definition"],
    ...institutionalLabels.map((label, index) => [index === 0 ? "ic2025" : null, index + 1, label]),
    ...Object.entries(researchLabels).map(([code, label], index) => [index === 0 ? "research2025" : null, Number(code), label]),
  ];
  return {
    source,
    sheets: {
      README: [],
      data: [CARNEGIE_2025_DATA_HEADER, ...institutions],
      labels,
      values,
    },
  };
}

function institution(unitId, name, city, state, researchCode, institutionalCode) {
  const row = Array(CARNEGIE_2025_DATA_HEADER.length).fill(null);
  row[0] = Number(unitId);
  row[1] = name;
  row[2] = city;
  row[3] = state;
  row[4] = institutionalCode;
  row[5] = institutionalLabels[institutionalCode - 1];
  row[8] = researchCode;
  row[9] = researchLabels[researchCode];
  return row;
}

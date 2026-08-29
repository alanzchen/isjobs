import { createHash } from "node:crypto";

export const CARNEGIE_2025_DATA_HEADER = Object.freeze([
  "unitid",
  "instnm",
  "city",
  "stabbr",
  "ic2025",
  "ic2025name",
  "saec2025",
  "saec2025name",
  "research2025",
  "research2025name",
  "appeal",
  "SAECvisgroup",
  "control",
  "hbcu",
  "pbi",
  "annhsi",
  "tribal",
  "aanapisi",
  "hsi",
  "nasnti",
  "landgrant",
  "womenonly",
  "medical",
  "rpu",
  "cce",
  "lpp",
  "basic2021",
  "ic2025size",
  "size_avg",
  "ic2025alf",
  "associate_avg",
  "bachelor_avg",
  "masters_avg",
  "rdoc_avg",
  "ppdoc_avg",
  "odoc_avg",
  "apm",
  "apm_max_cip2",
  "apm_max_cip2_name",
  "apm_max_cip2percent",
  "apm_appliedstudies",
  "apm_art",
  "apm_theological",
  "apm_nursing",
  "apm_business",
  "apm_law",
  "apm_as",
  "apm_tes",
  "apm_prof",
  "gpm",
  "gpm_max_cip2",
  "gpm_max_cip2name",
  "gpm_max_cip2percent",
  "gpm_appliedstudies",
  "gpm_art",
  "gpm_theological",
  "gpm_nursing",
  "gpm_business",
  "gpm_law",
  "gpm_as",
  "gpm_tes",
  "gpm_prof",
  "setting2025",
  "highest_degree_2025",
  "herd_2021",
  "herd_2022",
  "herd_2023",
  "herd_avg",
  "rdoc_2021",
  "rdoc_2022",
  "rdoc_2023",
  "saec_earnings",
  "saec_compearn",
  "earnings_ratio",
  "pell_2023",
  "pell_ratio",
  "saec_asian_2023",
  "saec_aina_2023",
  "saec_black_2023",
  "saec_hispanic_2023",
  "saec_nhpi_2023",
  "saec_white_2023",
  "saec_two_or_more_2023",
  "saec_urm_2023",
  "saec_urm_ratio",
  "access_ratio",
  "OMENRYP_ALL_POOLED_SUPP",
  "OMENRAP_ALL_POOLED_SUPP",
  "OMAWDP8_ALL_POOLED_SUPP",
  "OMENRUP_ALL_POOLED_SUPP",
  "NPT4_PUB",
  "NPT4_PRIV",
  "PCTFLOAN_DCS_POOLED_SUPP",
  "GRAD_DEBT_MDN_SUPP",
]);

const researchClassifications = Object.freeze({
  "-2": Object.freeze({
    sourceCode: "-2",
    storedCode: "-2",
    label: "No research designation",
  }),
  "1": Object.freeze({
    sourceCode: "1",
    storedCode: "R1",
    label: "Research 1: Very High Spending and Doctorate Production",
  }),
  "2": Object.freeze({
    sourceCode: "2",
    storedCode: "R2",
    label: "Research 2: High Spending and Doctorate Production",
  }),
  "3": Object.freeze({
    sourceCode: "3",
    storedCode: "RCU",
    label: "Research Colleges and Universities",
  }),
});

const institutionalLabels = Object.freeze([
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
]);

const institutionalClassifications = Object.freeze(Object.fromEntries(
  institutionalLabels.map((label, index) => [String(index + 1), label]),
));

const stateCodes = Object.freeze({
  alabama: "AL",
  alaska: "AK",
  "american samoa": "AS",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  "district of columbia": "DC",
  "federated states of micronesia": "FM",
  florida: "FL",
  georgia: "GA",
  guam: "GU",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  "marshall islands": "MH",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  "northern marianas": "MP",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  palau: "PW",
  pennsylvania: "PA",
  "puerto rico": "PR",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  "virgin islands": "VI",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
});

const expectedSheetHeaders = Object.freeze({
  data: CARNEGIE_2025_DATA_HEADER,
  labels: Object.freeze(["Variable name", "Description", "Source"]),
  values: Object.freeze(["Variable", "Value", "Definition"]),
});

const sha256Pattern = /^[0-9a-f]{64}$/u;
const unitIdPattern = /^[0-9]{6}$/u;
const whitespacePattern = /\s+/gu;

const isObject = (value) => value !== null && !Array.isArray(value) && typeof value === "object";
const compareText = (left, right) => left.localeCompare(right, "en");
const normalizedText = (value) => String(value ?? "").normalize("NFKC").trim().replace(whitespacePattern, " ");
const comparableText = (value) => normalizedText(value).toLocaleLowerCase("en-US");

const equalArrays = (left, right) => left.length === right.length
  && left.every((value, index) => value === right[index]);

const requireNonEmptyText = (value, label) => {
  const normalized = normalizedText(value);
  if (!normalized) throw new Error(`${label} must be a non-empty string`);
  return normalized;
};

const normalizeUnitId = (value, label = "UNITID") => {
  const normalized = typeof value === "number" && Number.isInteger(value)
    ? String(value)
    : normalizedText(value);
  if (!unitIdPattern.test(normalized)) throw new Error(`${label} must be exactly six digits`);
  return normalized;
};

const normalizeState = (value) => {
  const normalized = comparableText(value).replaceAll(".", "");
  if (!normalized) return "";
  if (/^[a-z]{2}$/u.test(normalized)) return normalized.toUpperCase();
  return stateCodes[normalized] ?? "";
};

const isUnitedStates = (country) => {
  const normalized = comparableText(country).replaceAll(".", "");
  return !normalized || new Set([
    "united states",
    "united states of america",
    "us",
    "usa",
  ]).has(normalized);
};

const headerIndex = Object.freeze(Object.fromEntries(
  CARNEGIE_2025_DATA_HEADER.map((name, index) => [name, index]),
));

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function validateCarnegieSource(source) {
  if (!isObject(source) || source.schemaVersion !== 1 || source.editionYear !== 2025) {
    throw new Error("Carnegie source metadata must use schema version 1 and edition 2025");
  }
  for (const field of [
    "sourceName",
    "sourceFile",
    "sourceUrl",
    "workbookUrl",
    "publishedOn",
    "retrievedOn",
    "license",
    "licenseUrl",
  ]) {
    requireNonEmptyText(source[field], `Carnegie source ${field}`);
  }
  if (!sha256Pattern.test(source.sha256)) throw new Error("Carnegie source SHA-256 is invalid");
  if (!Array.isArray(source.expectedSheets)
    || !equalArrays(source.expectedSheets, ["README", "data", "labels", "values"])) {
    throw new Error("Carnegie source expectedSheets is invalid");
  }
  if (!Number.isInteger(source.expectedDataRowCount) || source.expectedDataRowCount < 2) {
    throw new Error("Carnegie source expectedDataRowCount is invalid");
  }
  return source;
}

export function validateCarnegieWorkbook({ sheets, source }) {
  validateCarnegieSource(source);
  if (!isObject(sheets)) throw new Error("Carnegie workbook sheets are invalid");
  for (const sheetName of source.expectedSheets) {
    if (!Array.isArray(sheets[sheetName])) throw new Error(`Carnegie workbook is missing sheet ${sheetName}`);
  }
  if (sheets.README.length !== 0) throw new Error("Carnegie README sheet layout changed");
  if (sheets.data.length !== source.expectedDataRowCount) {
    throw new Error(`Carnegie data sheet must contain exactly ${source.expectedDataRowCount} rows including its header`);
  }
  for (const [sheetName, expectedHeader] of Object.entries(expectedSheetHeaders)) {
    if (!Array.isArray(sheets[sheetName][0]) || !equalArrays(sheets[sheetName][0], expectedHeader)) {
      throw new Error(`Carnegie ${sheetName} sheet header changed`);
    }
  }
  if (sheets.data.some((row) => !Array.isArray(row) || row.length !== CARNEGIE_2025_DATA_HEADER.length)) {
    throw new Error("Carnegie data sheet row width changed");
  }
  validateLabelsSheet(sheets.labels);
  validateValuesSheet(sheets.values);

  const seenUnitIds = new Set();
  const institutions = sheets.data.slice(1).map((row, rowIndex) => {
    const displayRow = rowIndex + 2;
    const unitId = normalizeUnitId(row[headerIndex.unitid], `Carnegie row ${displayRow} UNITID`);
    if (seenUnitIds.has(unitId)) throw new Error(`Carnegie UNITID ${unitId} is duplicated`);
    seenUnitIds.add(unitId);
    const name = requireNonEmptyText(row[headerIndex.instnm], `Carnegie row ${displayRow} institution name`);
    const city = requireNonEmptyText(row[headerIndex.city], `Carnegie row ${displayRow} city`);
    const state = normalizeState(requireNonEmptyText(row[headerIndex.stabbr], `Carnegie row ${displayRow} state`));
    if (!state) throw new Error(`Carnegie row ${displayRow} state is not recognized`);

    const researchSourceCode = String(row[headerIndex.research2025]);
    const research = researchClassifications[researchSourceCode];
    if (!research || row[headerIndex.research2025name] !== research.label) {
      throw new Error(`Carnegie row ${displayRow} research classification is invalid`);
    }
    const institutionalCode = String(row[headerIndex.ic2025]);
    const institutionalLabel = institutionalClassifications[institutionalCode];
    if (!institutionalLabel || row[headerIndex.ic2025name] !== institutionalLabel) {
      throw new Error(`Carnegie row ${displayRow} institutional classification is invalid`);
    }

    return Object.freeze({
      unitId,
      name,
      normalizedName: comparableText(name),
      city,
      normalizedCity: comparableText(city),
      state,
      researchCode: research.storedCode,
      researchLabel: research.label,
      institutionalCode,
      institutionalLabel,
    });
  });
  return Object.freeze(institutions);
}

function validateLabelsSheet(rows) {
  if (rows.length !== CARNEGIE_2025_DATA_HEADER.length + 1) {
    throw new Error("Carnegie labels sheet row count changed");
  }
  const variables = rows.slice(1).map((row) => row[0]);
  if (!equalArrays(variables, CARNEGIE_2025_DATA_HEADER)) {
    throw new Error("Carnegie labels sheet variables changed");
  }
  if (rows.slice(1).some((row) => row.length !== 3 || !normalizedText(row[1]) || !normalizedText(row[2]))) {
    throw new Error("Carnegie labels sheet contains invalid metadata");
  }
}

function validateValuesSheet(rows) {
  if (rows.some((row) => !Array.isArray(row) || row.length !== 3)) {
    throw new Error("Carnegie values sheet row width changed");
  }
  const mappings = { ic2025: new Map(), research2025: new Map() };
  let variable = "";
  for (const row of rows.slice(1)) {
    if (row[0] !== null) variable = String(row[0]);
    if (!Object.hasOwn(mappings, variable)) continue;
    mappings[variable].set(String(row[1]), row[2]);
  }
  const expectedResearch = Object.fromEntries(
    Object.values(researchClassifications).map(({ sourceCode, label }) => [sourceCode, label]),
  );
  for (const [variable, expected] of [
    ["research2025", expectedResearch],
    ["ic2025", institutionalClassifications],
  ]) {
    if (mappings[variable].size !== Object.keys(expected).length
      || Object.entries(expected).some(([code, label]) => mappings[variable].get(code) !== label)) {
      throw new Error(`Carnegie values sheet ${variable} definitions changed`);
    }
  }
}

export function normalizeUniversityInput(input) {
  const sourceKind = Array.isArray(input)
    ? "array"
    : Array.isArray(input?.universities)
      ? "universities"
      : Array.isArray(input?.jobs)
        ? "jobs"
        : "";
  const entries = sourceKind === "array" ? input : input?.[sourceKind];
  if (!Array.isArray(entries) || entries.length > 20_000) {
    throw new Error("University input must be an array, a universities array, or a jobs array with at most 20,000 entries");
  }

  const byName = new Map();
  for (const [index, entry] of entries.entries()) {
    if (!isObject(entry)) throw new Error(`University input row ${index + 1} must be an object`);
    if (sourceKind === "jobs" && Object.hasOwn(entry, "universityId") && !normalizedText(entry.universityId)) {
      continue;
    }
    const canonicalName = normalizedText(entry.canonicalName ?? entry.name ?? entry.university);
    if (!canonicalName) {
      if (sourceKind === "jobs") continue;
      throw new Error(`University input row ${index + 1} has no canonical name`);
    }
    const candidate = {
      canonicalName,
      city: normalizedText(entry.city),
      stateProvince: normalizedText(entry.stateProvince ?? entry.state_province ?? entry.state),
      country: normalizedText(entry.country),
      ipedsUnitId: extractIpedsUnitId(entry, index),
    };
    const existing = byName.get(canonicalName);
    byName.set(canonicalName, existing ? mergeUniversity(existing, candidate) : candidate);
  }
  return [...byName.values()].sort((left, right) => compareText(left.canonicalName, right.canonicalName));
}

function extractIpedsUnitId(entry, index) {
  const values = [];
  if (entry.ipedsUnitId !== undefined && entry.ipedsUnitId !== null && entry.ipedsUnitId !== "") {
    values.push(normalizeUnitId(entry.ipedsUnitId, `University input row ${index + 1} ipedsUnitId`));
  }
  if (entry.identifiers !== undefined) {
    if (!Array.isArray(entry.identifiers)) throw new Error(`University input row ${index + 1} identifiers must be an array`);
    for (const identifier of entry.identifiers) {
      if (!isObject(identifier)) throw new Error(`University input row ${index + 1} identifier is invalid`);
      if (identifier.namespace === "ipeds_unitid") {
        values.push(normalizeUnitId(identifier.value, `University input row ${index + 1} IPEDS UNITID`));
      }
    }
  }
  const unique = [...new Set(values)];
  if (unique.length > 1) throw new Error(`University input row ${index + 1} has conflicting IPEDS UNITIDs`);
  return unique[0] ?? "";
}

function mergeUniversity(existing, candidate) {
  const merged = { ...existing };
  for (const field of ["city", "stateProvince", "country", "ipedsUnitId"]) {
    if (merged[field] && candidate[field] && merged[field] !== candidate[field]) {
      throw new Error(`${existing.canonicalName} has conflicting ${field} values`);
    }
    merged[field] ||= candidate[field];
  }
  return merged;
}

export function validateReviewedMappings(
  input,
  universities,
  institutions = [],
  expectedSourceSha256,
) {
  if (!isObject(input) || input.schemaVersion !== 1 || input.editionYear !== 2025 || !Array.isArray(input.mappings)) {
    throw new Error("Reviewed Carnegie mappings must use schema version 1 and edition 2025");
  }
  if (input.sourceSha256 !== undefined && !sha256Pattern.test(input.sourceSha256)) {
    throw new Error("Reviewed Carnegie mappings sourceSha256 is invalid");
  }
  if (expectedSourceSha256 && input.sourceSha256 !== expectedSourceSha256) {
    throw new Error("Reviewed Carnegie mappings do not match the pinned workbook SHA-256");
  }
  const universityNames = new Set(universities.map(({ canonicalName }) => canonicalName));
  const institutionsByUnitId = new Map(institutions.map((institution) => [institution.unitId, institution]));
  const institutionsByName = new Map();
  for (const institution of institutions) {
    const candidates = institutionsByName.get(institution.normalizedName) ?? [];
    candidates.push(institution);
    institutionsByName.set(institution.normalizedName, candidates);
  }
  const byName = new Map();
  const byUnitId = new Map();
  for (const [index, mapping] of input.mappings.entries()) {
    if (!isObject(mapping)) throw new Error(`Reviewed mapping ${index + 1} must be an object`);
    const canonicalName = requireNonEmptyText(mapping.canonicalName, `Reviewed mapping ${index + 1} canonicalName`);
    const unitId = normalizeUnitId(mapping.unitId, `Reviewed mapping ${index + 1} UNITID`);
    const reason = requireNonEmptyText(mapping.reason, `Reviewed mapping ${index + 1} reason`);
    const officialCity = normalizedText(mapping.officialCity);
    const officialState = normalizeState(mapping.officialState);
    if (!universityNames.has(canonicalName)) throw new Error(`Reviewed mapping names unknown university ${canonicalName}`);
    if (byName.has(canonicalName)) throw new Error(`Reviewed mapping duplicates university ${canonicalName}`);
    if (byUnitId.has(unitId)) throw new Error(`Reviewed mapping duplicates UNITID ${unitId}`);
    if (Boolean(officialCity) !== Boolean(officialState)) {
      throw new Error(`Reviewed mapping ${canonicalName} must provide both officialCity and officialState`);
    }
    const selectedInstitution = institutionsByUnitId.get(unitId);
    if (institutions.length > 0
      && (!selectedInstitution || selectedInstitution.normalizedName !== comparableText(canonicalName))) {
      throw new Error(`Reviewed mapping ${canonicalName} must preserve an exact normalized Carnegie name`);
    }
    const sameNameCandidates = institutionsByName.get(comparableText(canonicalName)) ?? [];
    if (sameNameCandidates.length > 1 && (!officialCity || !officialState)) {
      throw new Error(`Reviewed mapping ${canonicalName} is ambiguous and requires officialCity plus officialState`);
    }
    if (officialCity && officialState) {
      if (!selectedInstitution
        || selectedInstitution.normalizedCity !== comparableText(officialCity)
        || selectedInstitution.state !== officialState) {
        throw new Error(`Reviewed mapping ${canonicalName} disambiguation does not match UNITID ${unitId}`);
      }
    }
    const reviewed = Object.freeze({ canonicalName, unitId, reason, officialCity, officialState });
    byName.set(canonicalName, reviewed);
    byUnitId.set(unitId, reviewed);
  }
  return byName;
}

export function matchUniversitiesToCarnegie({ universities, institutions, reviewedMappings }) {
  const byUnitId = new Map(institutions.map((institution) => [institution.unitId, institution]));
  const byName = new Map();
  for (const institution of institutions) {
    const candidates = byName.get(institution.normalizedName) ?? [];
    candidates.push(institution);
    byName.set(institution.normalizedName, candidates);
  }
  const claimedUnitIds = new Map();
  const matches = [];
  const reviewCandidates = [];
  const ambiguous = [];
  const unmatched = [];

  for (const university of universities) {
    const reviewed = reviewedMappings.get(university.canonicalName);
    if (university.ipedsUnitId && reviewed && university.ipedsUnitId !== reviewed.unitId) {
      throw new Error(`${university.canonicalName} has conflicting existing and reviewed IPEDS UNITIDs`);
    }
    if (university.ipedsUnitId || reviewed) {
      const unitId = university.ipedsUnitId || reviewed.unitId;
      const institution = byUnitId.get(unitId);
      if (!institution) throw new Error(`${university.canonicalName} maps to unknown Carnegie UNITID ${unitId}`);
      addMatch(matches, claimedUnitIds, university, institution, university.ipedsUnitId ? "existing_identifier" : "reviewed_mapping");
      continue;
    }

    const nameCandidates = byName.get(comparableText(university.canonicalName)) ?? [];
    if (!isUnitedStates(university.country)) {
      unmatched.push(reportUniversity(university, "outside_united_states"));
      continue;
    }
    const normalizedCity = comparableText(university.city);
    const state = normalizeState(university.stateProvince);
    if (normalizedCity && state) {
      const locationCandidates = nameCandidates.filter(
        (candidate) => candidate.normalizedCity === normalizedCity && candidate.state === state,
      );
      if (locationCandidates.length === 1) {
        addMatch(matches, claimedUnitIds, university, locationCandidates[0], "exact_name_location");
      } else if (locationCandidates.length > 1) {
        ambiguous.push(reportCandidates(university, "ambiguous_exact_name_location", locationCandidates));
      } else if (nameCandidates.length > 0) {
        reviewCandidates.push(reportCandidates(university, "location_mismatch_requires_review", nameCandidates));
      } else {
        unmatched.push(reportUniversity(university, "no_exact_normalized_name"));
      }
      continue;
    }
    if (nameCandidates.length === 1) {
      reviewCandidates.push(reportCandidates(university, "exact_name_requires_review", nameCandidates));
    } else if (nameCandidates.length > 1) {
      ambiguous.push(reportCandidates(university, "ambiguous_exact_name", nameCandidates));
    } else {
      unmatched.push(reportUniversity(university, "no_exact_normalized_name"));
    }
  }

  const sortReports = (values) => values.sort((left, right) => compareText(left.canonicalName, right.canonicalName));
  return Object.freeze({
    matches: sortReports(matches),
    reviewCandidates: sortReports(reviewCandidates),
    ambiguous: sortReports(ambiguous),
    unmatched: sortReports(unmatched),
  });
}

function addMatch(matches, claimedUnitIds, university, institution, matchMethod) {
  const claimedBy = claimedUnitIds.get(institution.unitId);
  if (claimedBy && claimedBy !== university.canonicalName) {
    throw new Error(`Carnegie UNITID ${institution.unitId} is claimed by both ${claimedBy} and ${university.canonicalName}`);
  }
  claimedUnitIds.set(institution.unitId, university.canonicalName);
  matches.push(Object.freeze({
    canonicalName: university.canonicalName,
    unitId: institution.unitId,
    matchMethod,
    officialName: institution.name,
    officialCity: institution.city,
    officialState: institution.state,
    researchCode: institution.researchCode,
    researchLabel: institution.researchLabel,
    institutionalCode: institution.institutionalCode,
    institutionalLabel: institution.institutionalLabel,
  }));
}

const reportUniversity = (university, reason) => ({
  canonicalName: university.canonicalName,
  reason,
});

const reportCandidates = (university, reason, candidates) => ({
  canonicalName: university.canonicalName,
  reason,
  candidates: candidates.map((candidate) => ({
    unitId: candidate.unitId,
    officialName: candidate.name,
    city: candidate.city,
    state: candidate.state,
  })).sort((left, right) => left.unitId.localeCompare(right.unitId, "en")),
});

export function createCarnegiePreparation({ source, universities, institutions, reviewedMappings }) {
  validateCarnegieSource(source);
  const result = matchUniversitiesToCarnegie({ universities, institutions, reviewedMappings });
  const matchMethods = Object.fromEntries([
    "existing_identifier",
    "reviewed_mapping",
    "exact_name_location",
  ].map((method) => [method, result.matches.filter((match) => match.matchMethod === method).length]));
  const importBatch = Object.freeze({
    sourceName: source.sourceName,
    sourceFile: source.sourceFile,
    metadata: Object.freeze({
      sourceUrl: source.sourceUrl,
      workbookUrl: source.workbookUrl,
      publishedOn: source.publishedOn,
      retrievedOn: source.retrievedOn,
      sha256: source.sha256,
      edition: source.editionYear,
      license: source.license,
      licenseUrl: source.licenseUrl,
    }),
  });
  return Object.freeze({
    report: Object.freeze({
      sourceInstitutionCount: institutions.length,
      inputUniversityCount: universities.length,
      matchedCount: result.matches.length,
      matchMethods,
      reviewCandidateCount: result.reviewCandidates.length,
      ambiguousCount: result.ambiguous.length,
      unmatchedCount: result.unmatched.length,
      matches: result.matches.map(({ canonicalName, unitId, matchMethod }) => ({ canonicalName, unitId, matchMethod })),
      reviewCandidates: result.reviewCandidates,
      ambiguous: result.ambiguous,
      unmatched: result.unmatched,
    }),
    migrationInput: Object.freeze({
      schemaVersion: 1,
      editionYear: source.editionYear,
      importBatch,
      universities: result.matches.map((match) => ({
        canonicalName: match.canonicalName,
        unitId: match.unitId,
        researchCode: match.researchCode,
        researchLabel: match.researchLabel,
        institutionalCode: match.institutionalCode,
        institutionalLabel: match.institutionalLabel,
      })),
    }),
  });
}

export function createReviewCandidateManifest(preparation) {
  return {
    schemaVersion: 1,
    editionYear: 2025,
    status: "requires_review",
    sourceSha256: preparation.migrationInput.importBatch.metadata.sha256,
    candidates: preparation.report.reviewCandidates.map((entry) => ({
      canonicalName: entry.canonicalName,
      ...entry.candidates[0],
      reason: entry.reason,
    })),
    ambiguous: preparation.report.ambiguous,
  };
}

export function renderCarnegieMigrationSql(migrationInput) {
  validateMigrationInput(migrationInput);
  const batch = migrationInput.importBatch;
  const metadata = JSON.stringify(batch.metadata).replaceAll("'", "''");
  const rows = JSON.stringify(migrationInput.universities.map((row) => ({
    canonical_name: row.canonicalName,
    unitid: row.unitId,
    research_code: row.researchCode,
    research_label: row.researchLabel,
    institutional_code: row.institutionalCode,
    institutional_label: row.institutionalLabel,
  }))).replaceAll("'", "''");
  return `-- Carnegie-derived classification rows from the 2025 Public Data File.
-- Source: ${sqlComment(batch.metadata.sourceUrl)}
-- License: ${sqlComment(batch.metadata.license)} (${sqlComment(batch.metadata.licenseUrl)})
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

create temporary table pg_temp.carnegie_2025_reviewed_input (
  canonical_name text primary key,
  unitid text not null unique check (unitid ~ '^[0-9]{6}$'),
  research_code text not null check (research_code in ('R1', 'R2', 'RCU', '-2')),
  research_label text not null,
  institutional_code text not null check (institutional_code ~ '^([1-9]|[12][0-9]|3[01])$'),
  institutional_label text not null
) on commit drop;

insert into pg_temp.carnegie_2025_reviewed_input (
  canonical_name,
  unitid,
  research_code,
  research_label,
  institutional_code,
  institutional_label
)
select
  input.canonical_name,
  input.unitid,
  input.research_code,
  input.research_label,
  input.institutional_code,
  input.institutional_label
from jsonb_to_recordset('${rows}'::jsonb) as input(
  canonical_name text,
  unitid text,
  research_code text,
  research_label text,
  institutional_code text,
  institutional_label text
);

insert into public.import_batches (source_name, source_file, metadata)
values ('${sqlText(batch.sourceName)}', '${sqlText(batch.sourceFile)}', '${metadata}'::jsonb)
on conflict (source_name, source_file) do nothing;

do $migration$
begin
  if exists (
    select 1
    from public.import_batches
    where source_name = '${sqlText(batch.sourceName)}'
      and source_file = '${sqlText(batch.sourceFile)}'
      and metadata is distinct from '${metadata}'::jsonb
  ) then
    raise exception 'Existing Carnegie import batch metadata conflicts with the reviewed source';
  end if;

  if exists (
    select 1
    from pg_temp.carnegie_2025_reviewed_input reviewed
    join public.universities on universities.name = reviewed.canonical_name
    join public.university_external_identifiers identifiers
      on identifiers.identifier_namespace = 'ipeds_unitid'
     and (
       identifiers.university_id = universities.id
       or identifiers.identifier_value = reviewed.unitid
     )
    where identifiers.university_id is distinct from universities.id
       or identifiers.identifier_value is distinct from reviewed.unitid
  ) then
    raise exception 'Existing IPEDS UNITID conflicts with the reviewed Carnegie mapping';
  end if;

  if exists (
    select 1
    from pg_temp.carnegie_2025_reviewed_input reviewed
    join public.universities on universities.name = reviewed.canonical_name
    cross join lateral (
      values
        ('carnegie_research', reviewed.research_code, reviewed.research_label),
        ('carnegie_institutional', reviewed.institutional_code, reviewed.institutional_label)
    ) as classifications(
      classification_scheme,
      classification_code,
      classification_label
    )
    join public.university_classifications existing
      on existing.university_id = universities.id
     and existing.classification_scheme = classifications.classification_scheme
     and existing.edition_year = ${migrationInput.editionYear}
    join public.import_batches source_batch
      on source_batch.source_name = '${sqlText(batch.sourceName)}'
     and source_batch.source_file = '${sqlText(batch.sourceFile)}'
    where existing.classification_code is distinct from classifications.classification_code
       or existing.classification_label is distinct from classifications.classification_label
       or existing.import_batch_id is distinct from source_batch.id
  ) then
    raise exception 'Existing 2025 Carnegie classification conflicts with the reviewed source';
  end if;
end
$migration$;

insert into public.university_external_identifiers (
  university_id,
  identifier_namespace,
  identifier_value,
  import_batch_id
)
select
  universities.id,
  'ipeds_unitid',
  reviewed.unitid,
  import_batches.id
from pg_temp.carnegie_2025_reviewed_input reviewed
join public.universities on universities.name = reviewed.canonical_name
join public.import_batches
  on import_batches.source_name = '${sqlText(batch.sourceName)}'
 and import_batches.source_file = '${sqlText(batch.sourceFile)}'
where not exists (
  select 1
  from public.university_external_identifiers existing
  where existing.university_id = universities.id
    and existing.identifier_namespace = 'ipeds_unitid'
    and existing.identifier_value = reviewed.unitid
);

insert into public.university_classifications (
  university_id,
  classification_scheme,
  edition_year,
  classification_code,
  classification_label,
  import_batch_id
)
select
  universities.id,
  classifications.classification_scheme,
  ${migrationInput.editionYear},
  classifications.classification_code,
  classifications.classification_label,
  import_batches.id
from pg_temp.carnegie_2025_reviewed_input reviewed
join public.universities on universities.name = reviewed.canonical_name
cross join lateral (
  values
    ('carnegie_research', reviewed.research_code, reviewed.research_label),
    ('carnegie_institutional', reviewed.institutional_code, reviewed.institutional_label)
) as classifications(
  classification_scheme,
  classification_code,
  classification_label
)
join public.import_batches
  on import_batches.source_name = '${sqlText(batch.sourceName)}'
 and import_batches.source_file = '${sqlText(batch.sourceFile)}'
where not exists (
  select 1
  from public.university_classifications existing
  where existing.university_id = universities.id
    and existing.classification_scheme = classifications.classification_scheme
    and existing.edition_year = ${migrationInput.editionYear}
    and existing.classification_code = classifications.classification_code
    and existing.classification_label = classifications.classification_label
);
`;
}

function validateMigrationInput(input) {
  if (!isObject(input) || input.schemaVersion !== 1 || input.editionYear !== 2025
    || !isObject(input.importBatch) || !Array.isArray(input.universities)) {
    throw new Error("Carnegie migration input is invalid");
  }
  const names = new Set();
  const unitIds = new Set();
  for (const row of input.universities) {
    const canonicalName = requireNonEmptyText(row.canonicalName, "Migration canonicalName");
    const unitId = normalizeUnitId(row.unitId, `Migration UNITID for ${canonicalName}`);
    if (names.has(canonicalName) || unitIds.has(unitId)) throw new Error("Carnegie migration input contains duplicate mappings");
    names.add(canonicalName);
    unitIds.add(unitId);
    if (!new Set(["R1", "R2", "RCU", "-2"]).has(row.researchCode)) {
      throw new Error(`Migration research code for ${canonicalName} is invalid`);
    }
    if (!Object.hasOwn(institutionalClassifications, row.institutionalCode)
      || institutionalClassifications[row.institutionalCode] !== row.institutionalLabel) {
      throw new Error(`Migration institutional classification for ${canonicalName} is invalid`);
    }
    const sourceResearch = Object.values(researchClassifications).find(({ storedCode }) => storedCode === row.researchCode);
    if (!sourceResearch || sourceResearch.label !== row.researchLabel) {
      throw new Error(`Migration research classification for ${canonicalName} is invalid`);
    }
  }
}

const sqlText = (value) => requireNonEmptyText(value, "SQL metadata").replaceAll("'", "''");
const sqlComment = (value) => requireNonEmptyText(value, "SQL metadata").replace(/[\r\n]+/gu, " ");

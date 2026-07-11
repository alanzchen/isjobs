export const expectedHistoryCounts = Object.freeze({
  "2022": 43,
  "2023": 620,
  "2024": 612,
  "2025": 583,
});

export const historySources = Object.freeze([
  { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on", applicationId: "appGywEK5fv73jvVz", tableId: "tblawvU1429xtLcJp", viewId: "shrpQ0sicX994ayCb" },
  { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on", applicationId: "appyT2AUb4qWfC44W", tableId: "tbl2R1QbaR4mF4LSM", viewId: "shrYn086xzhZwpFlm" },
  { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on", applicationId: "appAGmoafes6vPLqp", tableId: "tbl4ElEre16wVhsef", viewId: "shrlqLhTiOYy9BUTF" },
  { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on", applicationId: "apppdcyC4WLog15Px", tableId: "tbl4ElEre16wVhsef", viewId: "shrqLLVxUzDjYRjlT" },
]);

const jobTypeMap = Object.freeze({
  "Assistant Professor": ["Assistant Professor"],
  "Associate Professor": ["Associate Professor"],
  Professor: ["Professor"],
  "Post-doc": ["Post-doc"],
  Other: ["Other"],
  "Teaching Faculty": ["Teaching Faculty"],
  "Teaching Position": ["Teaching Faculty"],
  "Open Rank": ["Assistant Professor", "Associate Professor", "Professor"],
});

const tenureTrackMap = Object.freeze({
  "tenure-track": "tenure_track",
  "non-tenure-track": "non_tenure_track",
  unsure: "unsure",
});

const knownRegions = new Set([
  "Africa",
  "Asia",
  "Europe",
  "Middle East",
  "North America",
  "Oceania",
  "South America",
  "Other",
]);

const maintainersBySeason = Object.freeze({
  "2022": [{ name: "Zenan \"Alan\" Chen", url: "https://zenan.ch/" }],
  "2023": [
    { name: "Yihong Liu", url: "https://blog.yihong-liu.com/" },
    { name: "Zenan \"Alan\" Chen", url: "https://zenan.ch/" },
  ],
  "2024": [
    { name: "Yihong Liu", url: "https://blog.yihong-liu.com/" },
    { name: "Jenny K Rhee", url: "" },
    { name: "Debapratim Ghosh", url: "" },
  ],
  "2025": [
    { name: "Bingze Xu", url: "https://www.rhsmith.umd.edu/directory/bingze-xu" },
    { name: "Feiyu E", url: "" },
  ],
});

const archiveRowFields = Object.freeze([
  "createdTime", "deadline", "position", "recordId", "region", "school",
  "schoolDepartment", "startDate", "tenureTrack", "type", "university", "url",
]);

const archiveRowFieldSet = new Set(archiveRowFields);

const cleanText = (value) => typeof value === "string" ? value.normalize("NFC").trim().replace(/\s+/gu, " ") : "";

const required = (value, recordId, field) => {
  const cleaned = cleanText(value);
  if (!cleaned) throw new Error(`${recordId}: ${field} is required`);
  return cleaned;
};

export const normalizeInstitutionName = (value) => cleanText(value);

const institutionKey = (value) => normalizeInstitutionName(value).toLocaleLowerCase("en-US");

export const mapJobTypes = (values) => [...new Set(values.flatMap((value) => {
  const type = cleanText(value);
  const mapped = jobTypeMap[type];
  if (!mapped) throw new Error(`Unsupported job type: ${type || "(blank)"}`);
  return mapped;
}))].sort((left, right) => left.localeCompare(right, "en"));

const canonicalizeUrl = (value, recordId) => {
  const raw = required(value, recordId, "URL");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${recordId}: URL must be a valid HTTP(S) URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${recordId}: URL must be a valid HTTP(S) URL`);
  }
  url.hash = "";
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/u, "");
  return url.toString();
};

const isCalendarDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const canonicalIsoTimestamp = (value) => typeof value === "string"
  && !Number.isNaN(Date.parse(value))
  && new Date(value).toISOString() === value;

const normalizeCalendarDate = (value, recordId, field) => {
  const date = cleanText(value);
  if (!date) return "";
  if (isCalendarDate(date)) return date;
  if (canonicalIsoTimestamp(date) && date.endsWith("T00:00:00.000Z") && isCalendarDate(date.slice(0, 10))) return date.slice(0, 10);
  throw new Error(`${recordId}: ${field} must be a valid calendar date`);
};

const normalizeTimestamp = (value, recordId, field) => {
  const timestamp = required(value, recordId, field);
  if (!canonicalIsoTimestamp(timestamp)) throw new Error(`${recordId}: ${field} must be a canonical ISO timestamp`);
  return timestamp;
};

const normalizedTenureTrack = (value, recordId) => {
  const sourceValue = required(value, recordId, "Tenure Track");
  const mapped = tenureTrackMap[sourceValue.toLocaleLowerCase("en-US")];
  if (!mapped) throw new Error(`${recordId}: unsupported Tenure Track value ${sourceValue}`);
  return mapped;
};

const normalizedRegion = (value, recordId) => {
  const region = required(value, recordId, "Region");
  if (!knownRegions.has(region)) throw new Error(`${recordId}: unsupported Region value ${region}`);
  return region;
};

export const historicalJobFingerprint = (job) => JSON.stringify([
  job.season,
  institutionKey(job.university),
  job.position,
  job.schoolDepartment,
  job.types,
  job.tenureTrack,
  job.region,
  job.deadline,
  job.canonicalUrl,
]);

const compareText = (left, right) => left.localeCompare(right, "en");

const assertSanitizedArchiveRow = (row) => {
  const recordId = cleanText(row?.recordId) || "(unknown record)";
  if (!row || Array.isArray(row) || typeof row !== "object") throw new Error(`${recordId}: snapshot row must be an object`);
  if (Object.hasOwn(row, "Created By")) throw new Error(`${recordId}: Created By is not permitted in history snapshots`);
  const unexpectedField = Object.keys(row).find((field) => !archiveRowFieldSet.has(field));
  if (unexpectedField) throw new Error(`${recordId}: unexpected snapshot field ${unexpectedField}`);
  const missingField = archiveRowFields.find((field) => !Object.hasOwn(row, field));
  if (missingField) throw new Error(`${recordId}: snapshot field ${missingField} is required`);
  if (!Array.isArray(row.type) || row.type.some((value) => typeof value !== "string")) {
    throw new Error(`${recordId}: type must be a string array`);
  }
  const invalidScalarField = archiveRowFields.find((field) => field !== "type" && typeof row[field] !== "string");
  if (invalidScalarField) throw new Error(`${recordId}: snapshot field ${invalidScalarField} must be a string`);
};

const assertSnapshotCounts = (snapshots) => {
  const snapshotsBySlug = new Map();
  for (const snapshot of snapshots) {
    if (!historySources.some((source) => source.slug === snapshot.slug)) throw new Error(`Unsupported history snapshot: ${snapshot.slug}`);
    if (!Array.isArray(snapshot.rows)) throw new Error(`${snapshot.slug}: rows must be an array`);
    if (snapshotsBySlug.has(snapshot.slug)) throw new Error(`Duplicate history snapshot: ${snapshot.slug}`);
    snapshotsBySlug.set(snapshot.slug, snapshot);
  }
  const expectedTotal = Object.values(expectedHistoryCounts).reduce((total, count) => total + count, 0);
  const actualTotal = [...snapshotsBySlug.values()].reduce((total, snapshot) => total + snapshot.rows.length, 0);
  const errors = historySources.flatMap(({ slug }) => {
    const actualCount = snapshotsBySlug.get(slug)?.rows.length ?? 0;
    return actualCount === expectedHistoryCounts[slug]
      ? []
      : [`${slug}: expected ${expectedHistoryCounts[slug]} records, received ${actualCount}`];
  });
  if (actualTotal !== expectedTotal) errors.push(`expected ${expectedTotal} records total, received ${actualTotal}`);
  if (errors.length) throw new Error(`Snapshot counts do not reconcile: ${errors.join("; ")}`);
};

export const normalizeHistorySnapshots = ({ snapshots, overrides = { records: {}, institutions: {} } }) => {
  assertSnapshotCounts(snapshots);
  const records = overrides.records ?? {};
  const institutions = overrides.institutions ?? {};
  const jobsByFingerprint = new Map();
  const universitiesByKey = new Map();
  const provenance = [];
  const unresolved = [];
  const recordIds = new Set();
  const allRows = snapshots.flatMap((snapshot) => snapshot.rows.map((row) => {
    assertSanitizedArchiveRow(row);
    return { ...row, season: snapshot.slug };
  }));
  const snapshotRecordIds = new Set(allRows.map((row) => row.recordId));
  const unmatchedRecordOverride = Object.keys(records).sort(compareText).find((recordId) => !snapshotRecordIds.has(recordId));
  if (unmatchedRecordOverride) throw new Error(`record override ${unmatchedRecordOverride} does not match a snapshot record`);

  for (const row of allRows) {
    const { recordId, season, createdTime, ...fields } = row;
    if (!historySources.some((source) => source.slug === season)) throw new Error(`${recordId}: unsupported season ${season}`);
    required(recordId, recordId || "(unknown record)", "recordId");
    if (recordIds.has(recordId)) throw new Error(`duplicate Airtable recordId ${recordId}`);
    recordIds.add(recordId);
    const recordOverride = records[recordId] ?? {};
    const fieldInstitution = season === "2022" ? fields.school : fields.university;
    const selectedInstitution = recordOverride.university ?? fieldInstitution;
    const overriddenInstitution = institutions[institutionKey(selectedInstitution)] ?? selectedInstitution;
    const university = required(overriddenInstitution, recordId, "University");
    const region = normalizedRegion(recordOverride.region ?? fields.region, recordId);
    const key = institutionKey(university);
    const existingUniversity = universitiesByKey.get(key);
    if (!existingUniversity) {
      universitiesByKey.set(key, { name: university, key, region });
    } else if (existingUniversity.region !== region) {
      throw new Error(`${recordId}: ${university} has conflicting regions`);
    }
    const position = required(recordOverride.position ?? fields.position, recordId, "Position");
    const sourceTypes = fields.type;
    if (!sourceTypes.length || sourceTypes.some((type) => !cleanText(type))) required("", recordId, "Type");
    const types = mapJobTypes(sourceTypes);
    const tenureTrack = normalizedTenureTrack(fields.tenureTrack, recordId);
    const deadline = normalizeCalendarDate(fields.deadline, recordId, "Deadline");
    const canonicalUrl = canonicalizeUrl(recordOverride.url ?? fields.url, recordId);
    const createdAt = normalizeTimestamp(createdTime, recordId, "createdTime");
    const schoolDepartment = season === "2022" ? "" : cleanText(fields.schoolDepartment);
    const metadata = season === "2022" && cleanText(fields.startDate)
      ? { startDate: normalizeCalendarDate(fields.startDate, recordId, "Start date") }
      : {};
    const job = { season, university, position, schoolDepartment, types, tenureTrack, region, deadline, canonicalUrl, createdAt, metadata };
    const fingerprint = historicalJobFingerprint(job);
    if (!jobsByFingerprint.has(fingerprint)) jobsByFingerprint.set(fingerprint, { ...job, fingerprint, recordIds: [recordId] });
    else jobsByFingerprint.get(fingerprint).recordIds.push(recordId);
    provenance.push({ recordId, season, jobFingerprint: fingerprint, createdAt });
  }

  const universities = [...universitiesByKey.values()].sort((left, right) => compareText(left.name, right.name));
  const aliases = allRows.reduce((items, row) => {
    const { recordId, season, ...fields } = row;
    const override = records[recordId] ?? {};
    const original = season === "2022" ? fields.school : fields.university;
    const name = normalizeInstitutionName(override.university ?? original);
    const university = universitiesByKey.get(institutionKey(institutions[institutionKey(name)] ?? name));
    if (university && name && name !== university.name && !items.some((item) => item.university === university.name && item.name === name)) {
      items.push({ university: university.name, name });
    }
    return items;
  }, []).sort((left, right) => compareText(left.university, right.university) || compareText(left.name, right.name));
  const jobs = [...jobsByFingerprint.values()].sort((left, right) => compareText(left.fingerprint, right.fingerprint));
  const coalesced = jobs.filter((job) => job.recordIds.length > 1).map((job) => ({ season: job.season, recordIds: [...job.recordIds].sort(compareText) }))
    .sort((left, right) => compareText(left.season, right.season) || compareText(left.recordIds.join("\0"), right.recordIds.join("\0")));
  const urls = new Map();
  for (const job of jobs) {
    if (!urls.has(job.canonicalUrl)) urls.set(job.canonicalUrl, []);
    urls.get(job.canonicalUrl).push({ season: job.season, fingerprint: job.fingerprint });
  }
  const sharedUrls = [...urls.entries()].filter(([, occurrences]) => occurrences.length > 1)
    .map(([canonicalUrl, occurrences]) => ({
      canonicalUrl,
      jobs: [...occurrences].sort((left, right) => compareText(left.season, right.season) || compareText(left.fingerprint, right.fingerprint)),
    }))
    .sort((left, right) => compareText(left.canonicalUrl, right.canonicalUrl));
  const appliedOverrides = [
    ...Object.entries(records).sort(([left], [right]) => compareText(left, right)).map(([recordId, fields]) => ({
      kind: "record",
      recordId,
      fields: Object.fromEntries(Object.entries(fields).sort(([left], [right]) => compareText(left, right))),
    })),
    ...Object.entries(institutions).sort(([left], [right]) => compareText(left, right)).map(([institutionKeyValue, university]) => ({
      kind: "institution",
      institutionKey: institutionKeyValue,
      university,
    })),
  ];
  const seasonReport = historySources.map(({ slug }) => ({
    slug,
    sourceRecords: allRows.filter((row) => row.season === slug).length,
    jobs: jobs.filter((job) => job.season === slug).length,
    provenance: provenance.filter((row) => row.season === slug).length,
  }));

  return {
    seasons: historySources.map(({ slug, label }) => ({ slug, label })),
    maintainers: Object.entries(maintainersBySeason).flatMap(([season, maintainers]) => maintainers.map((maintainer, index) => ({
      season,
      name: maintainer.name,
      url: maintainer.url,
      affiliation: "",
      displayOrder: index + 1,
    }))),
    universities,
    aliases,
    jobs,
    provenance: provenance.sort((left, right) => compareText(left.recordId, right.recordId)),
    report: { seasons: seasonReport, coalesced, sharedUrls, overrides: appliedOverrides, unresolved: unresolved.sort(compareText) },
  };
};

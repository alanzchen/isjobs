export const expectedHistoryCounts = Object.freeze({
  "2022": 43,
  "2023": 620,
  "2024": 612,
  "2025": 583,
});

export const historySources = Object.freeze([
  { slug: "2022", label: "2022-23", sharedViewUrl: "https://airtable.com/embed/shrpQ0sicX994ayCb?backgroundColor=gray&viewControls=on" },
  { slug: "2023", label: "2023-24", sharedViewUrl: "https://airtable.com/embed/shrYn086xzhZwpFlm?backgroundColor=gray&viewControls=on" },
  { slug: "2024", label: "2024-25", sharedViewUrl: "https://airtable.com/embed/appAGmoafes6vPLqp/shrlqLhTiOYy9BUTF?viewControls=on" },
  { slug: "2025", label: "2025-26", sharedViewUrl: "https://airtable.com/embed/apppdcyC4WLog15Px/shrqLLVxUzDjYRjlT?viewControls=on" },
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
  "North America",
  "Oceania",
  "South America",
  "Other",
]);

const maintainersBySeason = Object.freeze({
  "2022": ["Zenan \"Alan\" Chen"],
  "2023": ["Yihong Liu", "Zenan \"Alan\" Chen"],
  "2024": ["Yihong Liu", "Jenny K Rhee", "Debapratim Ghosh"],
  "2025": ["Bingze Xu", "Feiyu E"],
});

const cleanText = (value) => typeof value === "string" ? value.normalize("NFC").trim().replace(/\s+/gu, " ") : "";

const required = (value, recordId, field) => {
  const cleaned = cleanText(value);
  if (!cleaned) throw new Error(`${recordId}: ${field} is required`);
  return cleaned;
};

export const normalizeInstitutionName = (value) => cleanText(value);

const institutionKey = (value) => normalizeInstitutionName(value).toLocaleLowerCase("en-US");

export const mapJobTypes = (values) => values.flatMap((value) => {
  const type = cleanText(value);
  const mapped = jobTypeMap[type];
  if (!mapped) throw new Error(`Unsupported job type: ${type || "(blank)"}`);
  return mapped;
});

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

const normalizeDate = (value, recordId, field, { required: isRequired = false } = {}) => {
  const date = cleanText(value);
  if (!date && !isRequired) return "";
  if (!date) throw new Error(`${recordId}: ${field} is required`);
  if (Number.isNaN(Date.parse(date))) throw new Error(`${recordId}: ${field} must be a valid date`);
  return date;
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
  job.type,
  job.tenureTrack,
  job.region,
  job.deadline,
  job.canonicalUrl,
]);

const compareText = (left, right) => left.localeCompare(right, "en");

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
  const allRows = snapshots.flatMap((snapshot) => snapshot.rows.map((row) => ({ ...row, season: snapshot.slug })));

  for (const row of allRows) {
    const { recordId, season, createdTime, ...fields } = row;
    if (Object.hasOwn(fields, "Created By")) throw new Error(`${recordId}: Created By is not permitted in history snapshots`);
    if (!historySources.some((source) => source.slug === season)) throw new Error(`${recordId}: unsupported season ${season}`);
    required(recordId, recordId || "(unknown record)", "recordId");
    if (recordIds.has(recordId)) throw new Error(`duplicate Airtable recordId ${recordId}`);
    recordIds.add(recordId);
    const recordOverride = records[recordId] ?? {};
    const fieldInstitution = season === "2022" ? fields.School : fields.University;
    const selectedInstitution = recordOverride.university ?? fieldInstitution;
    const overriddenInstitution = institutions[institutionKey(selectedInstitution)] ?? selectedInstitution;
    const university = required(overriddenInstitution, recordId, "University");
    const key = institutionKey(university);
    const existingUniversity = universitiesByKey.get(key);
    if (!existingUniversity) {
      universitiesByKey.set(key, { name: university, key, region: normalizedRegion(fields.Region, recordId) });
    } else if (existingUniversity.region !== normalizedRegion(fields.Region, recordId)) {
      throw new Error(`${recordId}: ${university} has conflicting regions`);
    }
    const position = required(fields.Position, recordId, "Position");
    const sourceTypes = Array.isArray(fields.Type) ? fields.Type : [fields.Type];
    if (!sourceTypes.length || sourceTypes.some((type) => !cleanText(type))) required("", recordId, "Type");
    const types = mapJobTypes(sourceTypes);
    const tenureTrack = normalizedTenureTrack(fields["Tenure Track"], recordId);
    const region = normalizedRegion(fields.Region, recordId);
    const deadline = normalizeDate(fields.Deadline, recordId, "Deadline");
    const canonicalUrl = canonicalizeUrl(recordOverride.url ?? fields.URL, recordId);
    const createdAt = normalizeDate(createdTime, recordId, "createdTime", { required: true });
    const schoolDepartment = season === "2022" ? "" : cleanText(fields["School & Department"]);
    const metadata = season === "2022" && cleanText(fields["Start date"])
      ? { startDate: normalizeDate(fields["Start date"], recordId, "Start date") }
      : {};
    const jobFingerprints = [];
    for (const type of types) {
      const job = { season, university, position, schoolDepartment, type, tenureTrack, region, deadline, canonicalUrl, createdAt, metadata };
      const fingerprint = historicalJobFingerprint(job);
      jobFingerprints.push(fingerprint);
      if (!jobsByFingerprint.has(fingerprint)) jobsByFingerprint.set(fingerprint, { ...job, fingerprint, recordIds: [recordId] });
      else jobsByFingerprint.get(fingerprint).recordIds.push(recordId);
    }
    provenance.push({ recordId, season, jobFingerprints, createdAt });
  }

  const universities = [...universitiesByKey.values()].sort((left, right) => compareText(left.name, right.name));
  const aliases = allRows.reduce((items, row) => {
    const { recordId, season, createdTime, ...fields } = row;
    const override = records[recordId] ?? {};
    const original = season === "2022" ? fields.School : fields.University;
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
    const key = `${job.season}\0${job.canonicalUrl}`;
    if (!urls.has(key)) urls.set(key, []);
    urls.get(key).push(job.fingerprint);
  }
  const sharedUrls = [...urls.entries()].filter(([, fingerprints]) => fingerprints.length > 1).map(([key, fingerprints]) => {
    const [season, canonicalUrl] = key.split("\0");
    return { season, canonicalUrl, fingerprints: [...fingerprints].sort(compareText) };
  }).sort((left, right) => compareText(left.season, right.season) || compareText(left.canonicalUrl, right.canonicalUrl));

  return {
    seasons: historySources.map(({ slug, label }) => ({ slug, label })),
    maintainers: Object.entries(maintainersBySeason).flatMap(([season, names]) => names.map((name) => ({ season, name }))),
    universities,
    aliases,
    jobs,
    provenance: provenance.sort((left, right) => compareText(left.recordId, right.recordId)),
    report: { coalesced, sharedUrls, unresolved: unresolved.sort(compareText) },
  };
};

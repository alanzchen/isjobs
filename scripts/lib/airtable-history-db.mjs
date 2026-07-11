import { expectedHistoryCounts } from "./airtable-history.mjs";

const CONFIRMATION = "IMPORT_VERIFIED_AIRTABLE_HISTORY";
const SLUGS = ["2022", "2023", "2024", "2025"];
const MIGRATION_0003 = Object.freeze({
  version: "0003",
  name: "airtable_history_import",
  checksum: "9926d15ba198f8dee7a9c5c3f07e4200c7e8b72933b8bfd4affd1675ded821a7",
});
const json = JSON.stringify;
const order = (a, b) => String(a) === String(b) ? 0 : String(a) < String(b) ? -1 : 1;
const query = (marker, sql) => "/* history_import:" + marker + " */ " + sql;
const count = (rows) => Number(rows[0]?.inserted_count ?? 0);
const fail = (message) => { throw new Error("Import accounting failure: " + message); };

const assertClient = (sql) => {
  if (!sql || typeof sql.begin !== "function") throw new Error("A Postgres client is required");
};

const assertMigration = async (tx) => {
  const rows = await tx.unsafe(query("migration", "select version,name,checksum from schema_migrations where version = '0003'"));
  if (!rows.some((row) => String(row.version) === MIGRATION_0003.version
    && String(row.name) === MIGRATION_0003.name
    && String(row.checksum) === MIGRATION_0003.checksum)) {
    throw new Error("Required migration 0003_airtable_history_import.sql is not applied");
  }
};

const protectedSql = query("protected_state", "with state as ("
  + "select 'users'::text name,count(*)::bigint row_count,encode(digest(coalesce(string_agg(to_jsonb(users)::text,E'\\\\n' order by id),''),'sha256'),'hex') row_sha256,array[]::text[] job_ids from users "
  + "union all select 'sessions',count(*)::bigint,encode(digest(coalesce(string_agg(to_jsonb(sessions)::text,E'\\\\n' order by id),''),'sha256'),'hex'),array[]::text[] from sessions "
  + "union all select 'applications',count(*)::bigint,encode(digest(coalesce(string_agg(to_jsonb(applications)::text,E'\\\\n' order by id),''),'sha256'),'hex'),array[]::text[] from applications "
  + "union all select 'season_2026',count(*)::bigint,encode(digest(coalesce(string_agg(to_jsonb(seasons)::text,E'\\\\n' order by id),''),'sha256'),'hex'),array[]::text[] from seasons where slug='2026' "
  + "union all select 'season_2026_maintainers',count(*)::bigint,encode(digest(coalesce(string_agg(to_jsonb(season_maintainers)::text,E'\\\\n' order by season_maintainers.id),''),'sha256'),'hex'),array[]::text[] from season_maintainers join seasons on seasons.id=season_maintainers.season_id where seasons.slug='2026' "
  + "union all select 'preexisting_jobs',count(*)::bigint,encode(digest(coalesce(string_agg(to_jsonb(jobs)::text,E'\\\\n' order by id),''),'sha256'),'hex'),coalesce(array_agg(id::text order by id),array[]::text[]) from jobs where $1::uuid[] is null or id=any($1::uuid[])"
  + ") select name,row_count,row_sha256,job_ids from state order by name");

const signature = (rows) => rows.map((row) => [String(row.name), String(row.row_count), String(row.row_sha256)])
  .sort(([left], [right]) => order(left, right));

const prepare = (plan) => {
  if (!plan?.manifest?.manifestSha256) fail("manifest SHA-256 is required");
  for (const field of ["seasons", "maintainers", "universities", "aliases", "jobs", "provenance", "snapshots"]) {
    if (!Array.isArray(plan?.[field])) fail(field + " is required");
  }
  if (!Array.isArray(plan.manifest.snapshots)) fail("manifest snapshots are required");
  const manifest = new Map();
  for (const item of plan.manifest.snapshots) {
    const slug = String(item?.slug ?? "");
    if (!SLUGS.includes(slug) || manifest.has(slug) || !item?.filename || !item?.sourceId) fail("manifest sources are invalid");
    const expectedCount = expectedHistoryCounts[slug];
    if (Number(item.count) !== expectedCount) fail(slug + ": expected " + expectedCount + " records");
    manifest.set(slug, { slug, sourceFile: String(item.filename), sourceId: String(item.sourceId), count: Number(item.count) });
  }
  const raw = new Map();
  for (const snapshot of plan.snapshots) {
    const source = manifest.get(String(snapshot?.slug ?? ""));
    if (!source || !Array.isArray(snapshot?.rows) || source.sourceId !== String(snapshot.sourceId ?? "") || source.count !== snapshot.rows.length) fail("snapshot metadata does not match manifest");
    for (const rawRow of snapshot.rows) {
      const id = String(rawRow?.recordId ?? "");
      if (!id || raw.has(id)) fail("snapshot raw rows must have unique record IDs");
      raw.set(id, { rawRow, source });
    }
  }
  if (manifest.size !== 4 || plan.snapshots.length !== 4 || new Set(plan.snapshots.map((item) => item?.slug)).size !== 4 || raw.size !== 1858) fail("exactly four historical sources totaling 1858 records are required");
  const season = new Map();
  for (const item of plan.seasons) {
    const slug = String(item?.slug ?? "");
    if (!manifest.has(slug) || season.has(slug) || !item?.label) fail("historical seasons are invalid");
    season.set(slug, { slug, label: String(item.label) });
  }
  if (season.size !== 4) fail("all historical seasons are required");
  const jobs = new Map();
  for (const item of plan.jobs) {
    const fingerprint = String(item?.fingerprint ?? "");
    const currentSeason = String(item?.season ?? "");
    if (!fingerprint || jobs.has(fingerprint) || !manifest.has(currentSeason) || !Array.isArray(item?.recordIds) || !item.recordIds.length || !Array.isArray(item?.types)) fail("jobs are invalid");
    const recordIds = [...new Set(item.recordIds.map(String))].sort(order);
    if (recordIds.length !== item.recordIds.length) fail("jobs repeat source record IDs");
    jobs.set(fingerprint, {
      fingerprint, season: currentSeason, university: String(item.university ?? ""), position: String(item.position ?? ""),
      schoolDepartment: String(item.schoolDepartment ?? ""), types: item.types.map(String), tenureTrack: String(item.tenureTrack ?? ""),
      region: String(item.region ?? ""), deadline: String(item.deadline ?? ""), canonicalUrl: String(item.canonicalUrl ?? ""),
      createdAt: String(item.createdAt ?? ""), recordIds, legacyRecordId: recordIds[0], sourceFile: manifest.get(currentSeason).sourceFile,
    });
  }
  const provenance = new Map();
  for (const item of plan.provenance) {
    const id = String(item?.recordId ?? "");
    const rawSource = raw.get(id);
    const job = jobs.get(String(item?.jobFingerprint ?? ""));
    if (!id || provenance.has(id) || !rawSource || !job || String(item?.season ?? "") !== rawSource.source.slug || job.season !== rawSource.source.slug) fail("provenance is invalid");
    provenance.set(id, {
      sourceRecordId: id, sourceFile: rawSource.source.sourceFile, legacyRecordId: job.legacyRecordId,
      jobFingerprint: job.fingerprint, sourceRowUrl: String(rawSource.rawRow.url ?? ""), rawRow: rawSource.rawRow,
    });
  }
  if (raw.size !== provenance.size) fail("every raw row requires exactly one provenance row");
  for (const job of jobs.values()) {
    const ids = [...provenance.values()].filter((row) => row.jobFingerprint === job.fingerprint).map((row) => row.sourceRecordId).sort(order);
    if (json(ids) !== json(job.recordIds)) fail("job and provenance record IDs differ");
  }
  const maintainers = plan.maintainers.map((item) => {
    const currentSeason = String(item?.season ?? "");
    if (!manifest.has(currentSeason) || !item?.name) fail("maintainers are invalid");
    return { season: currentSeason, name: String(item.name) };
  }).sort((left, right) => order(left.season, right.season) || order(left.name, right.name));
  return {
    manifestSha256: String(plan.manifest.manifestSha256),
    sources: SLUGS.map((slug) => manifest.get(slug)),
    seasons: SLUGS.map((slug) => season.get(slug)),
    maintainers,
    universities: [...plan.universities].sort((left, right) => order(left.name, right.name)),
    aliases: [...plan.aliases].sort((left, right) => order(left.university, right.university) || order(left.name, right.name)),
    jobs: [...jobs.values()].sort((left, right) => order(left.fingerprint, right.fingerprint)),
    provenance: [...provenance.values()].sort((left, right) => order(left.sourceRecordId, right.sourceRecordId)),
  };
};

const write = {
  seasons: (tx, values) => tx.unsafe(query("seasons", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(slug text,label text)), inserted as (insert into seasons(slug,name,starts_on,ends_on,archive_note) select slug,label||' Job Market',make_date(slug::integer,6,1),make_date(slug::integer+1,5,31),'Imported from public Airtable history.' from input on conflict(slug) do nothing returning 1) select count(*)::integer inserted_count from inserted"), [json(values)]),
  maintainers: (tx, values) => tx.unsafe(query("maintainers", "with input as (select distinct season,name from jsonb_to_recordset($1::jsonb) as row(season text,name text)), inserted as (insert into season_maintainers(season_id,name,user_id) select seasons.id,input.name,null from input join seasons on seasons.slug=input.season where not exists(select 1 from season_maintainers current where current.season_id=seasons.id and current.name=input.name and current.user_id is null) returning 1) select count(*)::integer inserted_count from inserted"), [json(values)]),
  universities: (tx, values) => tx.unsafe(query("universities", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(name text,key text,region text)), inserted as (insert into universities(name,slug,website,city,state_province,country,region) select name,trim(both '-' from lower(regexp_replace(name,'[^a-zA-Z0-9]+','-','g')))||'-'||substring(md5(name),1,8),'','','','','',region from input where name<>'' and region<>'' and not exists(select 1 from universities current left join university_aliases aliases on aliases.university_id=current.id where lower(current.name)=lower(input.name) or lower(aliases.alias)=lower(input.name)) on conflict(name) do nothing returning 1) select count(*)::integer inserted_count from inserted"), [json(values)]),
  aliases: (tx, values) => tx.unsafe(query("aliases", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(university text,name text)), inserted as (insert into university_aliases(university_id,alias) select universities.id,input.name from input join universities on lower(universities.name)=lower(input.university) where input.name<>'' and lower(input.name)<>lower(input.university) and not exists(select 1 from university_aliases current where current.university_id=universities.id and lower(current.alias)=lower(input.name)) on conflict(university_id,alias) do nothing returning 1) select count(*)::integer inserted_count from inserted"), [json(values)]),
};

const assertUniversityResolution = async (tx, universities) => {
  const rows = await tx.unsafe(query("university_resolution", "with input as (select distinct name from jsonb_to_recordset($1::jsonb) as row(name text)), matches as (select input.name requested,universities.id from input join universities on lower(universities.name)=lower(input.name) union select input.name,universities.id from input join university_aliases aliases on lower(aliases.alias)=lower(input.name) join universities on universities.id=aliases.university_id), grouped as (select input.name,count(distinct matches.id) matched from input left join matches on matches.requested=input.name group by input.name) select name,matched from grouped where matched<>1"), [json(universities)]);
  if (rows.length) throw new Error("University resolution is missing or ambiguous");
};

const writeBatches = async (tx, plan) => count(await tx.unsafe(query("batches", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(slug text,\"sourceFile\" text,\"sourceId\" text,\"manifestSha256\" text)), inserted as (insert into import_batches(season_id,source_name,source_file,metadata) select seasons.id,'airtable_history',input.\"sourceFile\",jsonb_build_object('sourceId',input.\"sourceId\",'manifestSha256',input.\"manifestSha256\") from input join seasons on seasons.slug=input.slug on conflict(source_name,source_file) do nothing returning 1) select count(*)::integer inserted_count from inserted"), [json(plan.sources.map((source) => ({ slug: source.slug, sourceFile: source.sourceFile, sourceId: source.sourceId, manifestSha256: plan.manifestSha256 })))]));

const writeJobs = (tx, values) => tx.unsafe(query("jobs", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(fingerprint text,season text,university text,position text,\"schoolDepartment\" text,\"jobTypes\" jsonb,\"tenureTrack\" text,region text,deadline text,\"canonicalUrl\" text,\"createdAt\" text,\"sourceFile\" text,\"legacyRecordId\" text)), inserted as (insert into jobs(slug,position_name,season_id,university_id,university,school_department,url,canonical_url,job_types,tenure_track,deadline,region,status,source,posted_on,source_row_url,legacy_record_id,import_batch_id,submitted_by,approved_by,created_at,updated_at) select 'airtable-'||substring(encode(digest(input.fingerprint,'sha256'),'hex'),1,48),input.position,seasons.id,universities.id,universities.name,input.\"schoolDepartment\",input.\"canonicalUrl\",input.\"canonicalUrl\",array(select jsonb_array_elements_text(input.\"jobTypes\")),input.\"tenureTrack\",nullif(input.deadline,'')::date,input.region,'published','airtable_import',input.\"createdAt\"::timestamptz::date,input.\"canonicalUrl\",input.\"legacyRecordId\",batches.id,null,null,input.\"createdAt\"::timestamptz,input.\"createdAt\"::timestamptz from input join seasons on seasons.slug=input.season join lateral (select current.id,current.name from universities current where lower(current.name)=lower(input.university) union select current.id,current.name from university_aliases aliases join universities current on current.id=aliases.university_id where lower(aliases.alias)=lower(input.university)) universities on true join import_batches batches on batches.source_name='airtable_history' and batches.source_file=input.\"sourceFile\" on conflict(source,legacy_record_id) where legacy_record_id<>'' do nothing returning id,legacy_record_id) select input.fingerprint,coalesce(inserted.id,jobs.id) job_id,(inserted.id is not null) inserted from input left join inserted on inserted.legacy_record_id=input.\"legacyRecordId\" left join jobs on jobs.source='airtable_import' and jobs.legacy_record_id=input.\"legacyRecordId\" order by input.fingerprint"), [json(values.map((job) => ({ fingerprint: job.fingerprint, season: job.season, university: job.university, position: job.position, schoolDepartment: job.schoolDepartment, jobTypes: job.types, tenureTrack: job.tenureTrack, region: job.region, deadline: job.deadline, canonicalUrl: job.canonicalUrl, createdAt: job.createdAt, sourceFile: job.sourceFile, legacyRecordId: job.legacyRecordId })))]);

const writeProvenance = async (tx, values) => count(await tx.unsafe(query("provenance", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(\"sourceRecordId\" text,\"sourceFile\" text,\"legacyRecordId\" text,\"sourceRowUrl\" text,\"rawRow\" jsonb)), inserted as (insert into job_imports(job_id,import_batch_id,source_record_id,source_row_url,raw_row) select jobs.id,batches.id,input.\"sourceRecordId\",input.\"sourceRowUrl\",input.\"rawRow\" from input join import_batches batches on batches.source_name='airtable_history' and batches.source_file=input.\"sourceFile\" join jobs on jobs.source='airtable_import' and jobs.legacy_record_id=input.\"legacyRecordId\" on conflict(import_batch_id,source_record_id) do nothing returning 1) select count(*)::integer inserted_count from inserted"), [json(values)]));

const assertAccounting = async (tx, plan) => {
  const rows = await tx.unsafe(query("accounting", "with input as (select * from jsonb_to_recordset($1::jsonb) as row(\"sourceRecordId\" text,\"sourceFile\" text,\"legacyRecordId\" text)), files as (select distinct \"sourceFile\" from input), imported as (select job_imports.id,job_imports.source_record_id,job_imports.job_id from job_imports join import_batches on import_batches.id=job_imports.import_batch_id where import_batches.source_name='airtable_history' and import_batches.source_file in(select \"sourceFile\" from files)), invalid as (select jobs.id from jobs join imported on imported.job_id=jobs.id where jobs.status<>'published' or jobs.source<>'airtable_import' or jobs.season_id is null or jobs.university_id is null or jobs.submitted_by is not null or jobs.approved_by is not null or cardinality(jobs.job_types)=0), multiply as (select source_record_id from imported group by source_record_id having count(*)<>1) select $2::integer expected_jobs,(select count(distinct job_id)::integer from imported) actual_jobs,$3::integer expected_provenance,(select count(*)::integer from imported) actual_provenance,$3::integer expected_distinct_source_ids,(select count(distinct source_record_id)::integer from imported) actual_distinct_source_ids,(select count(*)::integer from invalid) invalid_jobs,(select count(*)::integer from multiply) multiply_mapped_records"), [json(plan.provenance), plan.jobs.length, plan.provenance.length]);
  const row = rows[0] ?? {};
  if (Number(row.expected_jobs) !== Number(row.actual_jobs) || Number(row.expected_provenance) !== Number(row.actual_provenance) || Number(row.expected_distinct_source_ids) !== Number(row.actual_distinct_source_ids) || Number(row.invalid_jobs) !== 0 || Number(row.multiply_mapped_records) !== 0) throw new Error("Import accounting mismatch");
};

const assertReconciled = async (tx, plan) => {
  const payload = {
    seasons: plan.seasons,
    maintainers: plan.maintainers,
    aliases: plan.aliases,
    sources: plan.sources.map((source) => ({
      slug: source.slug, sourceFile: source.sourceFile, sourceId: source.sourceId, manifestSha256: plan.manifestSha256,
    })),
    jobs: plan.jobs,
    provenance: plan.provenance,
  };
  const rows = await tx.unsafe(query("reconcile", "with "
    + "expected_seasons as (select slug,label||' Job Market' name,make_date(slug::integer,6,1) starts_on,make_date(slug::integer+1,5,31) ends_on,'Imported from public Airtable history.' archive_note from jsonb_to_recordset($1::jsonb->'seasons') as row(slug text,label text)), "
    + "actual_seasons as (select slug,name,starts_on,ends_on,archive_note from seasons where slug in(select slug from expected_seasons)), "
    + "expected_maintainers as (select season,name from jsonb_to_recordset($1::jsonb->'maintainers') as row(season text,name text)), "
    + "actual_maintainers as (select seasons.slug season,season_maintainers.name from season_maintainers join seasons on seasons.id=season_maintainers.season_id join expected_maintainers on expected_maintainers.season=seasons.slug and expected_maintainers.name=season_maintainers.name where season_maintainers.user_id is null), "
    + "expected_batches as (select * from jsonb_to_recordset($1::jsonb->'sources') as row(slug text,\"sourceFile\" text,\"sourceId\" text,\"manifestSha256\" text)), "
    + "actual_batches as (select seasons.slug,batches.source_file \"sourceFile\",batches.metadata->>'sourceId' \"sourceId\",batches.metadata->>'manifestSha256' \"manifestSha256\" from import_batches batches join seasons on seasons.id=batches.season_id where batches.source_name='airtable_history' and batches.source_file in(select \"sourceFile\" from expected_batches)), "
    + "expected_jobs as (select 'airtable-'||substring(encode(digest(fingerprint,'sha256'),'hex'),1,48) slug,position,\"schoolDepartment\",\"jobTypes\",\"tenureTrack\",deadline,region,\"canonicalUrl\",\"createdAt\"::timestamptz created_at,season,university,\"legacyRecordId\",\"sourceFile\" from jsonb_to_recordset($1::jsonb->'jobs') as row(fingerprint text,season text,university text,position text,\"schoolDepartment\" text,\"jobTypes\" jsonb,\"tenureTrack\" text,region text,deadline text,\"canonicalUrl\" text,\"createdAt\" text,\"legacyRecordId\" text,\"sourceFile\" text)), "
    + "actual_jobs as (select jobs.slug,jobs.position_name position,jobs.school_department \"schoolDepartment\",to_jsonb(jobs.job_types) \"jobTypes\",jobs.tenure_track \"tenureTrack\",coalesce(jobs.deadline::text,'') deadline,jobs.region,jobs.canonical_url \"canonicalUrl\",jobs.created_at,seasons.slug season,universities.name university,jobs.legacy_record_id \"legacyRecordId\",batches.source_file \"sourceFile\" from jobs join seasons on seasons.id=jobs.season_id join universities on universities.id=jobs.university_id join import_batches batches on batches.id=jobs.import_batch_id where jobs.source='airtable_import' and jobs.legacy_record_id in(select \"legacyRecordId\" from expected_jobs)), "
    + "expected_provenance as (select * from jsonb_to_recordset($1::jsonb->'provenance') as row(\"sourceRecordId\" text,\"sourceFile\" text,\"legacyRecordId\" text,\"sourceRowUrl\" text,\"rawRow\" jsonb)), "
    + "actual_provenance as (select job_imports.source_record_id \"sourceRecordId\",batches.source_file \"sourceFile\",jobs.legacy_record_id \"legacyRecordId\",job_imports.source_row_url \"sourceRowUrl\",job_imports.raw_row \"rawRow\" from job_imports join jobs on jobs.id=job_imports.job_id join import_batches batches on batches.id=job_imports.import_batch_id where batches.source_name='airtable_history' and batches.source_file in(select \"sourceFile\" from expected_provenance)), "
    + "expected_aliases as (select lower(university) university,lower(name) name from jsonb_to_recordset($1::jsonb->'aliases') as row(university text,name text)), "
    + "actual_aliases as (select lower(universities.name) university,lower(aliases.alias) name from university_aliases aliases join universities on universities.id=aliases.university_id where lower(aliases.alias) in(select name from expected_aliases)) "
    + "select kind,detail from ("
    + "select 'season' kind,row_to_json(diff)::text detail from ((select * from expected_seasons except select * from actual_seasons) union all (select * from actual_seasons except select * from expected_seasons)) diff "
    + "union all select 'maintainer',row_to_json(diff)::text from ((select * from expected_maintainers except select * from actual_maintainers) union all (select * from actual_maintainers except select * from expected_maintainers)) diff "
    + "union all select 'batch',row_to_json(diff)::text from ((select * from expected_batches except select * from actual_batches) union all (select * from actual_batches except select * from expected_batches)) diff "
    + "union all select 'job',row_to_json(diff)::text from ((select * from expected_jobs except select * from actual_jobs) union all (select * from actual_jobs except select * from expected_jobs)) diff "
    + "union all select 'provenance',row_to_json(diff)::text from ((select * from expected_provenance except select * from actual_provenance) union all (select * from actual_provenance except select * from expected_provenance)) diff "
    + "union all select 'alias',row_to_json(diff)::text from ((select * from expected_aliases except select * from actual_aliases) union all (select * from actual_aliases except select * from expected_aliases)) diff"
    + ") mismatches"), [json(payload)]);
  if (rows.length) throw new Error("Import reconciliation mismatch: " + rows[0].kind);
  const jobRows = await tx.unsafe(query("reconcile_job_fields", "with expected as (select 'airtable-'||substring(encode(digest(input.fingerprint,'sha256'),'hex'),1,48) slug,input.position position_name,seasons.slug season,universities.name university,input.\"schoolDepartment\" school_department,input.\"canonicalUrl\" url,input.\"canonicalUrl\" canonical_url,input.\"jobTypes\" job_types,input.\"tenureTrack\" tenure_track,nullif(input.deadline,'')::date deadline,input.region,'published' status,'airtable_import' source,input.\"createdAt\"::timestamptz::date posted_on,input.\"canonicalUrl\" source_row_url,input.\"legacyRecordId\" legacy_record_id,batches.source_file import_source_file,null::uuid submitted_by,null::uuid approved_by,input.\"createdAt\"::timestamptz created_at,input.\"createdAt\"::timestamptz updated_at from jsonb_to_recordset($1::jsonb) as input(fingerprint text,season text,university text,position text,\"schoolDepartment\" text,\"jobTypes\" jsonb,\"tenureTrack\" text,region text,deadline text,\"canonicalUrl\" text,\"createdAt\" text,\"legacyRecordId\" text,\"sourceFile\" text) join seasons on seasons.slug=input.season join lateral(select current.id,current.name from universities current where lower(current.name)=lower(input.university) union select current.id,current.name from university_aliases aliases join universities current on current.id=aliases.university_id where lower(aliases.alias)=lower(input.university)) universities on true join import_batches batches on batches.source_name='airtable_history' and batches.source_file=input.\"sourceFile\"), actual as (select jobs.slug,jobs.position_name,seasons.slug season,universities.name university,jobs.school_department,jobs.url,jobs.canonical_url,to_jsonb(jobs.job_types) job_types,jobs.tenure_track,jobs.deadline,jobs.region,jobs.status,jobs.source,jobs.posted_on,jobs.source_row_url,jobs.legacy_record_id,batches.source_file import_source_file,jobs.submitted_by,jobs.approved_by,jobs.created_at,jobs.updated_at from jobs join seasons on seasons.id=jobs.season_id join universities on universities.id=jobs.university_id join import_batches batches on batches.id=jobs.import_batch_id where jobs.source='airtable_import' and jobs.legacy_record_id in(select legacy_record_id from expected)) select row_to_json(diff)::text detail from ((select * from expected except select * from actual) union all (select * from actual except select * from expected)) diff"), [json(plan.jobs)]);
  if (jobRows.length) throw new Error("Import reconciliation mismatch: job");
};

export const inspectHistoryImport = async ({ sql, plan }) => {
  assertClient(sql);
  const prepared = prepare(plan);
  return sql.begin(async (tx) => {
    await assertMigration(tx);
    const rows = await tx.unsafe(query("inspect", "with files as(select jsonb_array_elements_text($1::jsonb) source_file) select count(distinct batches.id)::integer batches,count(distinct jobs.id)::integer jobs,count(job_imports.id)::integer provenance from files left join import_batches batches on batches.source_name='airtable_history' and batches.source_file=files.source_file left join job_imports on job_imports.import_batch_id=batches.id left join jobs on jobs.id=job_imports.job_id"), [json(prepared.sources.map((source) => source.sourceFile))]);
    const current = { batches: Number(rows[0]?.batches ?? 0), jobs: Number(rows[0]?.jobs ?? 0), provenance: Number(rows[0]?.provenance ?? 0) };
    return { manifestSha256: prepared.manifestSha256, sourceRecordCount: prepared.provenance.length, plannedJobCount: prepared.jobs.length, current, pending: { batches: Math.max(0, 4 - current.batches), jobs: Math.max(0, prepared.jobs.length - current.jobs), provenance: Math.max(0, prepared.provenance.length - current.provenance) } };
  });
};

export const applyHistoryImport = async ({ sql, plan, expectedManifestSha256, confirmation }) => {
  if (confirmation !== CONFIRMATION) throw new Error("ALLOW_ISJOBS_HISTORY_IMPORT must equal " + CONFIRMATION);
  if (plan?.manifest?.manifestSha256 !== expectedManifestSha256) throw new Error("Manifest SHA-256 does not match the verified manifest");
  if (plan?.report?.unresolved?.length) throw new Error("Cannot apply an import plan with unresolved records");
  assertClient(sql);
  const prepared = prepare(plan);
  return sql.begin(async (tx) => {
    await tx.unsafe(query("lock", "select pg_advisory_xact_lock(hashtext('isjobs_airtable_history_import'))"));
    await assertMigration(tx);
    const before = await tx.unsafe(protectedSql, [null]);
    const jobIds = before.find((row) => row.name === "preexisting_jobs")?.job_ids ?? [];
    const inserted = {
      seasons: count(await write.seasons(tx, prepared.seasons)),
      maintainers: count(await write.maintainers(tx, prepared.maintainers)),
      universities: count(await write.universities(tx, prepared.universities)),
    };
    await assertUniversityResolution(tx, prepared.universities);
    inserted.aliases = count(await write.aliases(tx, prepared.aliases));
    inserted.batches = await writeBatches(tx, prepared);
    const jobs = await writeJobs(tx, prepared.jobs);
    inserted.jobs = jobs.filter((row) => row.inserted).length;
    inserted.provenance = await writeProvenance(tx, prepared.provenance);
    const after = await tx.unsafe(protectedSql, [jobIds]);
    if (json(signature(before)) !== json(signature(after))) throw new Error("Protected database state changed during Airtable history import");
    await assertAccounting(tx, prepared);
    await assertReconciled(tx, prepared);
    return { manifestSha256: prepared.manifestSha256, sourceRecordCount: prepared.provenance.length, jobCount: prepared.jobs.length, inserted };
  });
};

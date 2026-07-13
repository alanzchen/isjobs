import type postgres from "postgres";

import {
  canonicalizeUrl,
  canModerateJobs,
  correctApplicationStatus,
  detectDuplicateJob,
  type ApplicationStatus,
  type JobIdentity,
  type JobType,
  type Region,
} from "@/lib/domain";
import { getSql, hasDatabaseUrl, shouldUseSampleData } from "@/lib/db/client";
import {
  sampleJobs,
  sampleSeasons,
  sampleUniversities,
  sampleUniversityAliases,
} from "@/lib/db/sample-data";
import type {
  ApplicationRecord,
  JobRecord,
  PublicUser,
  SavedJobFilterRecord,
  SeasonMaintainerRecord,
  SeasonRecord,
  UserRecord,
  UniversityRecord,
} from "@/lib/db/types";
import { filterPublishedJobs, type PublicJobFilters } from "@/lib/job-records";
import {
  toPublicJobRecord,
  type PublicJobRecord,
} from "@/lib/public-records";
import { compareSeasonsDescending, resolveCurrentSeason } from "@/lib/seasons";
import { buildStatusChangeBody } from "@/lib/timeline";
import {
  sameUniversityText,
  searchUniversityOptions,
  type UniversityOption,
} from "@/lib/universities";
import type { ApplicationDraft, JobSubmissionResult } from "@/lib/workflows";

export type JobFilters = PublicJobFilters & { limit?: number };

const defaultPublicJobLimit = 500;
export const maximumPublicJobLimit = 1000;
export const publicJobsPageSize = 50;
export type PublishedJobsPage = { jobs: PublicJobRecord[]; totalCount: number };

type SqlExecutor = postgres.Sql | postgres.TransactionSql;
type ModerationAction = "approve" | "archive" | "reject";

export async function listSeasons(): Promise<SeasonRecord[]> {
  if (shouldUseSampleData()) {
    return [...sampleSeasons].sort(compareSeasonsDescending);
  }

  const sql = getSql();
  const [seasonRows, maintainerRows] = await Promise.all([
    sql`
      select *
      from seasons
      order by starts_on desc, slug desc
    `,
    sql`
      select *
      from season_maintainers
      order by season_id, display_order, name
    `,
  ]);
  const maintainersBySeasonId = new Map<string, SeasonMaintainerRecord[]>();
  for (const row of maintainerRows) {
    const maintainer = mapSeasonMaintainer(row);
    maintainersBySeasonId.set(maintainer.seasonId, [
      ...(maintainersBySeasonId.get(maintainer.seasonId) ?? []),
      maintainer,
    ]);
  }
  return seasonRows.map((row) => mapSeason(row, maintainersBySeasonId.get(String(row.id)) ?? []));
}

export async function getSeasonBySlug(slug: string): Promise<SeasonRecord | undefined> {
  const seasons = await listSeasons();
  return seasons.find((season) => season.slug === slug);
}

export async function getCurrentSeason(date = new Date()): Promise<SeasonRecord | undefined> {
  return resolveCurrentSeason(await listSeasons(), date);
}

export async function listPublishedJobs(filters: JobFilters = {}): Promise<PublicJobRecord[]> {
  const limit = clampPublicJobLimit(filters.limit);
  if (shouldUseSampleData()) {
    return filterPublishedJobs(sampleJobs, filters).slice(0, limit).map(toPublicJobRecord);
  }

  const sql = getSql();
  const seasonSlug = filters.seasonSlug?.trim() || null;
  const query = filters.q?.trim() || null;
  const types = filters.types ?? [];
  const regions = filters.regions ?? [];
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.status = 'published'
      and (${seasonSlug}::text is null or seasons.slug = ${seasonSlug})
      and (
        ${query}::text is null
        or to_tsvector(
          'english',
          jobs.position_name || ' ' || jobs.university || ' ' || jobs.school_department || ' ' || jobs.region
        ) @@ websearch_to_tsquery('english', ${query})
      )
      and (${types.length} = 0 or jobs.job_types && ${types}::text[])
      and (${regions.length} = 0 or coalesce(universities.region, jobs.region) = any(${regions}::text[]))
    order by jobs.deadline nulls last, jobs.created_at desc
    limit ${limit}
  `;
  return rows.map(mapJob).map(toPublicJobRecord);
}

export async function listCurrentSeasonPublishedJobs(filters: JobFilters = {}): Promise<PublicJobRecord[]> {
  const season = await getCurrentSeason();
  return listPublishedJobs({
    ...filters,
    seasonSlug: season?.slug,
  });
}

export async function listPublishedJobsForSeason(
  seasonSlug: string,
  filters: Omit<JobFilters, "seasonSlug"> = {},
): Promise<PublicJobRecord[]> {
  return listPublishedJobs({ ...filters, seasonSlug });
}

export async function listPublishedJobsPageForSeason(
  seasonSlug: string,
  filters: Omit<JobFilters, "seasonSlug" | "limit">,
  page: number,
): Promise<PublishedJobsPage> {
  const offset = (page - 1) * publicJobsPageSize;
  if (shouldUseSampleData()) {
    const matchingJobs = filterPublishedJobs(sampleJobs, { ...filters, seasonSlug });
    return {
      jobs: matchingJobs.slice(offset, offset + publicJobsPageSize).map(toPublicJobRecord),
      totalCount: matchingJobs.length,
    };
  }

  const sql = getSql();
  const normalizedSeasonSlug = seasonSlug.trim() || null;
  const query = filters.q?.trim() || null;
  const types = filters.types ?? [];
  const regions = filters.regions ?? [];
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name,
      count(*) over()::integer as total_count
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.status = 'published'
      and (${normalizedSeasonSlug}::text is null or seasons.slug = ${normalizedSeasonSlug})
      and (
        ${query}::text is null
        or to_tsvector(
          'english',
          jobs.position_name || ' ' || jobs.university || ' ' || jobs.school_department || ' ' || jobs.region
        ) @@ websearch_to_tsquery('english', ${query})
      )
      and (${types.length} = 0 or jobs.job_types && ${types}::text[])
      and (${regions.length} = 0 or coalesce(universities.region, jobs.region) = any(${regions}::text[]))
    order by jobs.deadline nulls last, jobs.created_at desc, jobs.id
    limit ${publicJobsPageSize}
    offset ${offset}
  `;
  return {
    jobs: rows.map(mapJob).map(toPublicJobRecord),
    totalCount: Number(rows[0]?.total_count ?? 0),
  };
}

export async function listUniversityOptions(query = ""): Promise<UniversityOption[]> {
  if (shouldUseSampleData()) {
    return searchUniversityOptions({
      universities: sampleUniversities,
      aliases: sampleUniversityAliases,
      query,
    });
  }

  const sql = getSql();
  const normalizedQuery = query.trim();
  const prefixPattern = normalizedQuery ? `${normalizedQuery}%` : "%";
  const pattern = normalizedQuery ? `%${normalizedQuery}%` : "%";
  const rows = await sql`
    select
      universities.*,
      matched_alias.alias as matched_alias,
      case
        when ${normalizedQuery}::text = '' then 5
        when lower(universities.name) = lower(${normalizedQuery}) then 0
        when lower(universities.name) like lower(${prefixPattern}) then 1
        when lower(universities.name) like lower(${pattern}) then 2
        when matched_alias.alias is not null then 3
        else 4
      end as match_rank
    from universities
    left join lateral (
      select university_aliases.alias
      from university_aliases
      where university_aliases.university_id = universities.id
        and ${normalizedQuery}::text <> ''
        and lower(university_aliases.alias) like lower(${pattern})
      order by
        case
          when lower(university_aliases.alias) = lower(${normalizedQuery}) then 0
          when lower(university_aliases.alias) like lower(${prefixPattern}) then 1
          else 2
        end,
        lower(university_aliases.alias)
      limit 1
    ) as matched_alias on true
    where ${normalizedQuery}::text = ''
      or lower(universities.name) like lower(${pattern})
      or lower(universities.city) like lower(${pattern})
      or lower(universities.state_province) like lower(${pattern})
      or lower(universities.country) like lower(${pattern})
      or matched_alias.alias is not null
    order by match_rank, lower(universities.name)
    limit 20
  `;
  return rows.map((row) => {
    const university = mapUniversity(row);
    return {
      id: university.id,
      name: university.name,
      city: university.city,
      stateProvince: university.stateProvince,
      country: university.country,
      region: university.region,
      ...(row.matched_alias ? { matchedAlias: String(row.matched_alias) } : {}),
    };
  });
}

export async function getUniversityById(universityId: string): Promise<UniversityRecord | undefined> {
  if (!universityId.trim()) {
    return undefined;
  }
  if (shouldUseSampleData()) {
    return sampleUniversities.find((university) => university.id === universityId);
  }

  const sql = getSql();
  const rows = await sql`
    select *
    from universities
    where id = ${universityId}
    limit 1
  `;
  return rows[0] ? mapUniversity(rows[0]) : undefined;
}

export async function findUniversityByNameOrAlias(nameOrAlias: string): Promise<UniversityRecord | undefined> {
  const query = nameOrAlias.trim();
  if (!query) {
    return undefined;
  }
  if (!hasDatabaseUrl()) {
    if (!shouldUseSampleData()) {
      return undefined;
    }
    const universities = sampleUniversities;
    const aliases = sampleUniversityAliases;

    const canonical = universities.find((university) => sameUniversityText(university.name, query));
    if (canonical) {
      return canonical;
    }

    const alias = aliases.find((candidate) => sameUniversityText(candidate.alias, query));
    return alias ? universities.find((university) => university.id === alias.universityId) : undefined;
  }

  const sql = getSql();
  const rows = await sql`
    select universities.*
    from universities
    left join university_aliases on university_aliases.university_id = universities.id
    where lower(universities.name) = lower(${query})
      or lower(university_aliases.alias) = lower(${query})
    order by case when lower(universities.name) = lower(${query}) then 0 else 1 end
    limit 1
  `;
  return rows[0] ? mapUniversity(rows[0]) : undefined;
}

export async function listModerationJobs(user: PublicUser): Promise<JobRecord[]> {
  const sql = getSql();
  const globallyAuthorized = canModerateJobs(user.role);
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where jobs.status in ('pending', 'published')
      and (
        ${globallyAuthorized}
        or exists (
          select 1
          from season_moderators
          where season_moderators.user_id = ${user.id}
            and season_moderators.season_id = jobs.season_id
        )
      )
    order by created_at desc
  `;
  return rows.map(mapJob);
}

export async function listSubmittedJobsForUser(userId: string): Promise<JobRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where submitted_by = ${userId}
    order by created_at desc
  `;
  return rows.map(mapJob);
}

export async function getPublishedJobBySlug(slug: string): Promise<PublicJobRecord | undefined> {
  if (shouldUseSampleData()) {
    const job = sampleJobs.find((candidate) => candidate.slug === slug && candidate.status === "published");
    return job ? toPublicJobRecord(job) : undefined;
  }

  const sql = getSql();
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.slug = ${slug}
      and jobs.status = 'published'
    limit 1
  `;
  return rows[0] ? toPublicJobRecord(mapJob(rows[0])) : undefined;
}

export async function getExistingJobIdentities(seasonId: string | null): Promise<JobIdentity[]> {
  const jobs = hasDatabaseUrl()
    ? await listJobIdentitiesForSeasonFromDb(getSql(), seasonId)
    : shouldUseSampleData()
      ? sampleJobs
      : [];
  return jobs.map(toJobIdentity);
}

export async function insertJobSubmission(job: JobSubmissionResult): Promise<JobRecord> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const seasonId = job.seasonId || null;
    await transaction`
      select pg_advisory_xact_lock(
        hashtextextended(
          'isjobs:job-submission:' || coalesce(${seasonId}::text, '<no-season>'),
          0
        )
      )
    `;

    const existingJobs = (await listJobIdentitiesForSeasonFromDb(transaction, seasonId)).map(toJobIdentity);
    const duplicate = detectDuplicateJob(existingJobs, {
      seasonId,
      positionName: job.positionName,
      university: job.university,
      schoolDepartment: job.schoolDepartment,
      url: job.url,
    });
    if (duplicate) {
      throw new Error("This job appears to already exist in the public database");
    }

    const rows = await transaction`
      insert into jobs (
        slug,
        position_name,
        season_id,
        university_id,
        university,
        school_department,
        url,
        canonical_url,
        job_types,
        tenure_track,
        deadline,
        region,
        status,
        source,
        submitted_by,
        submitter_anonymous,
        approved_by,
        approved_at
      )
      values (
        ${job.slug},
        ${job.positionName},
        ${seasonId},
        ${job.universityId || null},
        ${job.university},
        ${job.schoolDepartment},
        ${job.url},
        ${canonicalizeUrl(job.url)},
        ${job.type},
        ${job.tenureTrack},
        ${job.deadline || null},
        ${job.region},
        ${job.status},
        'user_submission',
        ${job.submittedBy},
        ${job.submitterAnonymous},
        ${job.status === "published" ? job.submittedBy : null},
        ${job.status === "published" ? new Date() : null}
      )
      returning *
    `;
    await addAuditLogWith(transaction, job.submittedBy, job.auditAction, "job", rows[0].id, {
      status: job.status,
      anonymous: job.submitterAnonymous,
    });
    return mapJob(rows[0]);
  });
}

export async function moderateJob({
  action,
  actor,
  jobId,
}: {
  action: ModerationAction;
  actor: PublicUser;
  jobId: string;
}): Promise<void> {
  const sql = getSql();
  const expectedStatus = action === "archive" ? "published" : "pending";
  const nextStatus = action === "approve" ? "published" : action === "reject" ? "rejected" : "archived";
  const globallyAuthorized = canModerateJobs(actor.role);

  await sql.begin(async (transaction) => {
    const rows = await transaction`
      update jobs
      set
        status = ${nextStatus},
        approved_by = case when ${action === "approve"} then ${actor.id}::uuid else approved_by end,
        approved_at = case when ${action === "approve"} then now() else approved_at end,
        updated_at = now()
      where jobs.id = ${jobId}
        and jobs.status = ${expectedStatus}
        and (
          ${globallyAuthorized}
          or exists (
            select 1
            from season_moderators
            where season_moderators.user_id = ${actor.id}
              and season_moderators.season_id = jobs.season_id
          )
        )
      returning jobs.id, jobs.season_id, jobs.status
    `;
    if (!rows[0]) {
      throw new Error("Unable to moderate this job");
    }
    const auditAction = action === "approve" ? "job.approved" : action === "reject" ? "job.rejected" : "job.archived";
    await addAuditLogWith(transaction, actor.id, auditAction, "job", jobId, {
      from: expectedStatus,
      to: nextStatus,
    });
  });
}

export async function findUserByEmail(email: string): Promise<UserRecord | undefined> {
  const sql = getSql();
  const rows = await sql`
    select *
    from users
    where lower(email) = lower(${email})
    limit 1
  `;
  return rows[0] ? mapUser(rows[0]) : undefined;
}

export async function findUserBySessionTokenHash(tokenHash: string): Promise<PublicUser | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const sql = getSql();
  const rows = await sql`
    select users.*
    from sessions
    join users on users.id = sessions.user_id
    where sessions.token_hash = ${tokenHash}
      and sessions.expires_at > now()
    limit 1
  `;
  return rows[0] ? stripPassword(mapUser(rows[0])) : undefined;
}

export async function userHasSeasonModeratorGrant(userId: string): Promise<boolean> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return false;
  }

  const sql = getSql();
  const rows = await sql`
    select 1
    from season_moderators
    where user_id = ${userId}
    limit 1
  `;
  return Boolean(rows[0]);
}

export async function createUser({
  name,
  email,
  passwordHash,
}: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<PublicUser> {
  const sql = getSql();
  const rows = await sql`
    insert into users (name, email, password_hash)
    values (${name}, ${email}, ${passwordHash})
    returning *
  `;
  return stripPassword(mapUser(rows[0]));
}

export async function createSession({
  userId,
  tokenHash,
  expiresAt,
}: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}): Promise<void> {
  const sql = getSql();
  await sql`
    insert into sessions (user_id, token_hash, expires_at)
    values (${userId}, ${tokenHash}, ${expiresAt})
  `;
}

export async function consumeAuthRateLimit({
  key,
  limit,
  windowSeconds,
}: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`
    insert into auth_rate_limits (rate_key, window_started_at, attempt_count, updated_at)
    values (${key}, now(), 1, now())
    on conflict (rate_key) do update
    set
      window_started_at = case
        when auth_rate_limits.window_started_at <= now() - (${windowSeconds} * interval '1 second')
          then now()
        else auth_rate_limits.window_started_at
      end,
      attempt_count = case
        when auth_rate_limits.window_started_at <= now() - (${windowSeconds} * interval '1 second')
          then 1
        else auth_rate_limits.attempt_count + 1
      end,
      updated_at = now()
    returning attempt_count <= ${limit} as allowed
  `;
  return Boolean(rows[0]?.allowed);
}

export async function deleteSession(tokenHash: string): Promise<void> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return;
  }

  const sql = getSql();
  await sql`
    delete from sessions
    where token_hash = ${tokenHash}
  `;
}

export async function listSavedJobFiltersForUser(userId: string): Promise<SavedJobFilterRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const rows = await sql`
    select *
    from saved_job_filters
    where user_id = ${userId}
    order by updated_at desc
  `;
  return rows.map(mapSavedJobFilter);
}

export async function insertSavedJobFilter({
  userId,
  name,
  q,
  types,
  regions,
}: {
  userId: string;
  name: string;
  q: string;
  types: JobType[];
  regions: Region[];
}): Promise<SavedJobFilterRecord> {
  const sql = getSql();
  const rows = await sql`
    insert into saved_job_filters (user_id, name, query, job_types, regions)
    values (${userId}, ${name}, ${q}, ${types}, ${regions})
    returning *
  `;
  return mapSavedJobFilter(rows[0]);
}

export async function deleteSavedJobFilter(filterId: string, userId: string): Promise<void> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return;
  }

  const sql = getSql();
  await sql`
    delete from saved_job_filters
    where id = ${filterId}
      and user_id = ${userId}
  `;
}

export async function insertApplication(application: ApplicationDraft): Promise<ApplicationRecord> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const rows = await transaction`
      insert into applications (
        user_id,
        job_id,
        external_title,
        external_organization,
        external_url,
        status,
        priority,
        deadline,
        notes
      )
      values (
        ${application.userId},
        ${application.jobId || null},
        ${application.externalTitle || ""},
        ${application.externalOrganization || ""},
        ${application.externalUrl || ""},
        ${application.status},
        ${application.priority},
        ${application.deadline || null},
        ${application.notes}
      )
      returning *
    `;
    await addApplicationEventWith(transaction, rows[0].id, application.userId, "created", application.notes);
    await addAuditLogWith(
      transaction,
      application.userId,
      application.auditAction,
      "application",
      rows[0].id,
      {},
    );
    return mapApplication(rows[0]);
  });
}

export async function ensureApplicationForPublicJob(application: ApplicationDraft): Promise<ApplicationRecord> {
  const jobId = application.jobId;
  if (!jobId) {
    throw new Error("Public job is required");
  }

  const sql = getSql();
  return sql.begin(async (transaction) => {
    const existing = await getApplicationForPublicJobWith(transaction, application.userId, jobId);
    if (existing) {
      return existing;
    }

    const jobRows = await transaction`
      select id, deadline
      from jobs
      where id = ${jobId}
        and status = 'published'
      limit 1
    `;
    if (!jobRows[0]) {
      throw new Error("Public job not found");
    }

    const rows = await transaction`
      insert into applications (
        user_id,
        job_id,
        external_title,
        external_organization,
        external_url,
        status,
        priority,
        deadline,
        notes
      )
      values (
        ${application.userId},
        ${jobId},
        '',
        '',
        '',
        ${application.status},
        ${application.priority},
        ${application.deadline || jobRows[0].deadline || null},
        ${application.notes}
      )
      on conflict (user_id, job_id) where job_id is not null do nothing
      returning *
    `;

    if (!rows[0]) {
      const raced = await getApplicationForPublicJobWith(transaction, application.userId, jobId);
      if (raced) {
        return raced;
      }
      throw new Error("Unable to track public job");
    }

    await addApplicationEventWith(
      transaction,
      rows[0].id,
      application.userId,
      "created",
      "Created from public job database.",
    );
    await addAuditLogWith(transaction, application.userId, application.auditAction, "application", rows[0].id, {
      jobId,
    });
    return mapApplication(rows[0]);
  });
}

export async function getApplicationForPublicJob(
  userId: string,
  jobId: string,
): Promise<ApplicationRecord | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  return getApplicationForPublicJobWith(getSql(), userId, jobId);
}

async function getApplicationForPublicJobWith(
  sql: SqlExecutor,
  userId: string,
  jobId: string,
): Promise<ApplicationRecord | undefined> {
  const rows = await sql`
    select
      applications.*,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region
    from applications
    join jobs on jobs.id = applications.job_id
    left join universities on universities.id = jobs.university_id
    where applications.user_id = ${userId}
      and applications.job_id = ${jobId}
    limit 1
  `;
  return rows[0] ? mapApplicationWithJob(rows[0]) : undefined;
}

export async function listTrackedPublicApplicationsForUser(
  userId: string,
): Promise<Array<{ jobId: string; applicationId: string }>> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const rows = await sql`
    select job_id, id
    from applications
    where user_id = ${userId}
      and job_id is not null
  `;
  return rows.map((row) => ({
    jobId: String(row.job_id),
    applicationId: String(row.id),
  }));
}

export async function listApplicationsForUser(userId: string): Promise<ApplicationRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const rows = await sql`
    select
      applications.*,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region
    from applications
    left join jobs on jobs.id = applications.job_id
    left join universities on universities.id = jobs.university_id
    where applications.user_id = ${userId}
    order by applications.updated_at desc
  `;
  return rows.map(mapApplicationWithJob);
}

export async function getApplicationForUser(
  applicationId: string,
  userId: string,
): Promise<ApplicationRecord | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const sql = getSql();
  const rows = await sql`
    select
      applications.*,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region
    from applications
    left join jobs on jobs.id = applications.job_id
    left join universities on universities.id = jobs.university_id
    where applications.id = ${applicationId}
      and applications.user_id = ${userId}
    limit 1
  `;
  return rows[0] ? mapApplicationWithJob(rows[0]) : undefined;
}

export async function listApplicationEvents(applicationId: string, userId: string) {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const rows = await sql`
    select *
    from application_events
    where application_id = ${applicationId}
      and user_id = ${userId}
    order by occurred_at desc
  `;
  return rows.map((row) => ({
    id: String(row.id),
    applicationId: String(row.application_id),
    userId: String(row.user_id),
    eventType: String(row.event_type),
    body: String(row.body ?? ""),
    occurredAt: asIso(row.occurred_at),
  }));
}

export async function updateApplicationStatus({
  applicationId,
  userId,
  requestedStatus,
  note,
}: {
  applicationId: string;
  userId: string;
  requestedStatus: ApplicationStatus;
  note: string;
}): Promise<void> {
  await changeApplicationStatus({
    applicationId,
    userId,
    requestedStatus,
    note,
    auditAction: "application.status_changed",
  });
}

export async function moveApplicationStatus({
  applicationId,
  userId,
  requestedStatus,
  note = "",
}: {
  applicationId: string;
  userId: string;
  requestedStatus: ApplicationStatus;
  note?: string;
}): Promise<void> {
  await changeApplicationStatus({
    applicationId,
    userId,
    requestedStatus,
    note,
    auditAction: "application.status_moved",
  });
}

async function changeApplicationStatus({
  applicationId,
  userId,
  requestedStatus,
  note,
  auditAction,
}: {
  applicationId: string;
  userId: string;
  requestedStatus: ApplicationStatus;
  note: string;
  auditAction: string;
}): Promise<void> {
  const sql = getSql();
  await sql.begin(async (transaction) => {
    const applicationRows = await transaction`
      select *
      from applications
      where id = ${applicationId}
        and user_id = ${userId}
      for update
    `;
    if (!applicationRows[0]) {
      throw new Error("Application not found");
    }

    const application = mapApplication(applicationRows[0]);
    const status = correctApplicationStatus(application.status, requestedStatus);
    if (status === application.status && !note.trim()) {
      return;
    }

    const updatedRows = await transaction`
      update applications
      set status = ${status}, notes = coalesce(nullif(${note}, ''), notes), updated_at = now()
      where id = ${applicationId}
        and user_id = ${userId}
        and status = ${application.status}
      returning *
    `;
    if (!updatedRows[0]) {
      throw new Error("Application changed before this update completed");
    }

    await addApplicationEventWith(
      transaction,
      applicationId,
      userId,
      "status_changed",
      buildStatusChangeBody(application.status, status, note),
    );
    await addAuditLogWith(transaction, userId, auditAction, "application", applicationId, {
      from: application.status,
      to: status,
    });
  });
}

export async function addApplicationEvent(
  applicationId: string,
  userId: string,
  eventType: string,
  body: string,
): Promise<void> {
  await addApplicationEventWith(getSql(), applicationId, userId, eventType, body);
}

async function addApplicationEventWith(
  sql: SqlExecutor,
  applicationId: string,
  userId: string,
  eventType: string,
  body: string,
): Promise<void> {
  await sql`
    insert into application_events (application_id, user_id, event_type, body)
    values (${applicationId}, ${userId}, ${eventType}, ${body})
  `;
}

export async function addAuditLog(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await addAuditLogWith(getSql(), actorId, action, entityType, entityId, metadata);
}

async function addAuditLogWith(
  sql: SqlExecutor,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await sql`
    insert into audit_log (actor_id, action, entity_type, entity_id, metadata)
    values (${actorId}, ${action}, ${entityType}, ${entityId}, ${JSON.stringify(metadata)})
  `;
}

async function listJobIdentitiesForSeasonFromDb(
  sql: SqlExecutor,
  seasonId: string | null,
): Promise<JobRecord[]> {
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where jobs.status in ('pending', 'published')
      and jobs.season_id is not distinct from ${seasonId}
  `;
  return rows.map(mapJob);
}

function toJobIdentity(job: JobRecord): JobIdentity {
  return {
    id: job.id,
    seasonId: job.seasonId,
    positionName: job.positionName,
    university: job.university,
    schoolDepartment: job.schoolDepartment,
    url: job.url,
  };
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    role: row.role as UserRecord["role"],
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function stripPassword(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function mapSeason(row: Record<string, unknown>, maintainers: SeasonMaintainerRecord[]): SeasonRecord {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    startsOn: asDate(row.starts_on),
    endsOn: asDate(row.ends_on),
    description: String(row.description ?? ""),
    archiveNote: String(row.archive_note ?? ""),
    maintainers,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapSeasonMaintainer(row: Record<string, unknown>): SeasonMaintainerRecord {
  return {
    id: String(row.id),
    seasonId: String(row.season_id),
    name: String(row.name),
    affiliation: String(row.affiliation ?? ""),
    url: String(row.url ?? ""),
    displayOrder: Number(row.display_order ?? 100),
    userId: row.user_id ? String(row.user_id) : null,
  };
}

function mapUniversity(row: Record<string, unknown>): UniversityRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    website: String(row.website ?? ""),
    city: String(row.city),
    stateProvince: String(row.state_province ?? ""),
    country: String(row.country),
    region: row.region as Region,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapJob(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row.id),
    slug: String(row.slug),
    positionName: String(row.position_name),
    university: String(row.university_name ?? row.university),
    universityId: row.university_id ? String(row.university_id) : null,
    schoolDepartment: String(row.school_department ?? ""),
    url: String(row.url),
    canonicalUrl: String(row.canonical_url),
    type: (row.job_types ?? []) as JobRecord["type"],
    tenureTrack: row.tenure_track as JobRecord["tenureTrack"],
    deadline: asDate(row.deadline),
    region: (row.university_region ?? row.region) as JobRecord["region"],
    status: row.status as JobRecord["status"],
    source: String(row.source ?? "user_submission"),
    seasonId: row.season_id ? String(row.season_id) : null,
    seasonSlug: String(row.season_slug ?? ""),
    seasonName: String(row.season_name ?? "Unassigned season"),
    submittedBy: row.submitted_by ? String(row.submitted_by) : null,
    submitterAnonymous: Boolean(row.submitter_anonymous ?? false),
    ...(row.submitter_name ? { submitterName: String(row.submitter_name) } : {}),
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    approvedAt: row.approved_at ? asIso(row.approved_at) : null,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapApplication(row: Record<string, unknown>): ApplicationRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    jobId: row.job_id ? String(row.job_id) : null,
    externalTitle: String(row.external_title ?? ""),
    externalOrganization: String(row.external_organization ?? ""),
    externalUrl: String(row.external_url ?? ""),
    status: row.status as ApplicationRecord["status"],
    priority: row.priority as ApplicationRecord["priority"],
    deadline: asDate(row.deadline),
    notes: String(row.notes ?? ""),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapApplicationWithJob(row: Record<string, unknown>): ApplicationRecord {
  const application = mapApplication(row);
  application.job = row.job_slug
    ? {
        slug: String(row.job_slug),
        positionName: String(row.job_position_name),
        university: String(row.job_university),
        region: row.job_region as JobRecord["region"],
      }
    : null;
  return application;
}

function mapSavedJobFilter(row: Record<string, unknown>): SavedJobFilterRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    q: String(row.query ?? ""),
    types: (row.job_types ?? []) as JobType[],
    regions: (row.regions ?? []) as Region[],
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function asIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value);
}

function asDate(value: unknown): string {
  if (!value) {
    return "";
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

function clampPublicJobLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return defaultPublicJobLimit;
  }
  return Math.min(maximumPublicJobLimit, Math.max(1, Math.trunc(value ?? defaultPublicJobLimit)));
}

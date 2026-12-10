import type postgres from "postgres";
import { cache } from "react";

import {
  canonicalizeUrl,
  canModerateJobs,
  correctApplicationStatus,
  detectDuplicateJob,
  trackerTitlePreferences,
  type ApiScope,
  type ApplicationStatus,
  type JobEditInput,
  type JobEditPatch,
  type JobIdentity,
  type JobStatus,
  type JobType,
  type Region,
  type TenureTrack,
  type TrackerTitlePreference,
  type TrackerApplicationPatch,
  type TrackerEventInput,
  type UserRole,
} from "@/lib/domain";
import {
  executeQueryWithDeadline,
  getSql,
  hasDatabaseUrl,
  shouldUseSampleData,
  withFreshTransaction,
} from "@/lib/db/client";
import {
  sampleJobs,
  sampleSeasons,
  sampleUniversities,
  sampleUniversityAliases,
  sampleUniversityClassifications,
} from "@/lib/db/sample-data";
import type {
  AccountCredentialSummary,
  AdminUserRecord,
  AdminUserSummary,
  ApiTokenKind,
  ApiTokenRecord,
  ApiTokenWithUser,
  ApplicationEventRecord,
  ApplicationRecord,
  JobRecord,
  ModeratorSeasonGrant,
  OAuthAuthorizationCodeRecord,
  OAuthClientRecord,
  OAuthRefreshTokenRecord,
  NewPasskeyCredential,
  PasskeyAdditionResult,
  PasskeyCredentialDescriptor,
  PasskeyCredentialRecord,
  PasskeyCredentialSummary,
  PasskeyCredentialWithUser,
  PasskeyRevocationResult,
  PasswordCredentialWithUser,
  PublicUser,
  SavedJobFilterRecord,
  SeasonMaintainerRecord,
  SeasonRecord,
  UserRecord,
  UniversityRecord,
  WebAuthnCeremony,
  WebAuthnChallengeRecord,
} from "@/lib/db/types";
import {
  filterPublishedJobs,
  type PublicJobFilterContext,
  type PublicJobFilters,
} from "@/lib/job-records";
import type { JobEditAccess } from "@/lib/job-edit-access";
import {
  privateJobsDefaultSort,
  publicJobsDefaultSort,
  type JobSort,
} from "@/lib/job-sort";
import {
  publicJobEditFields,
  toPublicJobDetailRecord,
  toPublicJobRecord,
  type PublicJobDetailRecord,
  type PublicJobEditChange,
  type PublicJobEditField,
  type PublicJobEditRecord,
  type PublicJobEditValue,
  type PublicJobRecord,
} from "@/lib/public-records";
import {
  compareSeasonsDescending,
  formatSeasonName,
  isSeasonSlug,
  resolveCurrentSeason,
} from "@/lib/seasons";
import { buildStatusChangeBody } from "@/lib/timeline";
import {
  normalizeUniversitySearchText,
  sameUniversityText,
  searchUniversityOptions,
  type UniversityOption,
} from "@/lib/universities";
import {
  maximumUniversityPage,
  publicUniversitiesPageSize,
  publicUniversityJobsPageSize,
  universityResearchFilterCode,
  type UniversityClassificationRecord,
  type UniversityDirectoryFilters,
  type UniversityDirectoryPage,
  type UniversityDirectoryRecord,
  type UniversityJobsPage,
  type UniversityProfileRecord,
  type UniversityResearchFilter,
  type UniversitySitemapRecord,
} from "@/lib/university-records";
import type { ApplicationDraft, JobSubmissionResult } from "@/lib/workflows";

export type JobFilters = PublicJobFilters & { limit?: number; offset?: number };
export type ApplicationListOptions = {
  seasonSlug?: string;
  statuses?: readonly ApplicationStatus[];
  notesPreviewLength?: number;
  limit?: number;
  offset?: number;
};
export type CollectionPageOptions = {
  limit?: number;
  offset?: number;
};
export type PrivateJobListOptions = CollectionPageOptions & {
  sort?: JobSort;
};
export type AdminUserFilters = CollectionPageOptions & {
  q?: string;
  role?: UserRole;
  status?: "active" | "suspended";
};
export type ModerationJobFilters = CollectionPageOptions & {
  q?: string;
  seasonSlug?: string;
  status?: JobStatus | "active";
  suggestions?: "any" | "pending" | "none";
  sort?: JobSort;
};
export type ModerationJobRecord = JobRecord & {
  pendingSuggestionCount: number;
  oldestPendingSuggestionAt?: string;
};
export type ModerationAttentionCounts = {
  pendingJobs: number;
  pendingSuggestions: number;
};
export type ApplicationEventListOptions = CollectionPageOptions;

const defaultPublicJobLimit = 500;
export const maximumPublicJobLimit = 1000;
export const publicJobsPageSize = 50;
const maximumApiTokenNameLength = 100;
const maximumApplicationNotesLength = 5000;
const expiredRowCleanupBatchSize = 100;
export type PublishedJobsPage = { jobs: PublicJobRecord[]; totalCount: number };

type SqlExecutor = postgres.Sql | postgres.TransactionSql;
type ModerationAction = "approve" | "archive" | "reject" | "reopen" | "republish";

const seasonModeratorCreditActions = [
  "job.approved",
  "job.archived",
  "job.rejected",
  "job.reopened",
  "job.republished",
  "job.updated",
] as const;

function jobOrderByFragment(sql: SqlExecutor, sort: JobSort) {
  switch (`${sort.key}:${sort.direction}`) {
    case "deadline:asc":
      return sql`jobs.deadline asc nulls last, jobs.created_at desc, jobs.id asc`;
    case "deadline:desc":
      return sql`jobs.deadline desc nulls last, jobs.created_at desc, jobs.id asc`;
    case "posted:asc":
      return sql`jobs.posted_on asc nulls last, jobs.created_at desc, jobs.id asc`;
    case "posted:desc":
      return sql`jobs.posted_on desc nulls last, jobs.created_at desc, jobs.id asc`;
    case "added:asc":
      return sql`jobs.created_at asc, jobs.id asc`;
    case "added:desc":
      return sql`jobs.created_at desc, jobs.id desc`;
    default:
      throw new Error(`Unsupported job sort: ${sort.key}:${sort.direction}`);
  }
}

function oauthAccessTokenName(clientName: string): string {
  return `OAuth: ${clientName}`.slice(0, maximumApiTokenNameLength);
}

async function listSeasonsForRequest(): Promise<SeasonRecord[]> {
  if (shouldUseSampleData()) {
    return [...sampleSeasons].sort(compareSeasonsDescending);
  }

  const rows = await executeQueryWithDeadline("public.seasons", (sql) => sql`
    select
      seasons.*,
      coalesce((
        select jsonb_agg(
          to_jsonb(season_maintainers)
          order by season_maintainers.display_order, season_maintainers.name
        )
        from season_maintainers
        where season_maintainers.season_id = seasons.id
      ), '[]'::jsonb) as maintainers
    from seasons
    order by seasons.starts_on desc, seasons.slug desc
  `);
  return rows.map((row) => mapSeason(row, mapSeasonMaintainers(row.maintainers)));
}

// Layouts and pages render in parallel. Request-scoped memoization prevents
// each consumer from opening its own duplicate season queries.
export const listSeasons = cache(listSeasonsForRequest);

export async function getSeasonBySlug(slug: string): Promise<SeasonRecord | undefined> {
  if (!isSeasonSlug(slug)) {
    return undefined;
  }
  const seasons = await listSeasons();
  return seasons.find((season) => season.slug === slug);
}

// Keep this season-page-only query off the shared season collection. Its two
// branches use the season-moderator primary key and the existing season-job and
// audit-entity indexes, then collapse duplicate credits once at the end.
export async function listSeasonModeratorNames(slug: string): Promise<string[]> {
  if (!isSeasonSlug(slug)) {
    return [];
  }
  if (shouldUseSampleData()) {
    return [];
  }

  const rows = await executeQueryWithDeadline("public.season-moderators", (sql) => sql`
    with selected_season as materialized (
      select seasons.id
      from seasons
      where seasons.slug = ${slug}
    ),
    credited_moderators as (
      select users.id, btrim(users.name) as name
      from season_moderators
      join selected_season on selected_season.id = season_moderators.season_id
      join users on users.id = season_moderators.user_id

      union all

      select actor.id, btrim(actor.name) as name
      from selected_season
      join jobs on jobs.season_id = selected_season.id
      join audit_log
        on audit_log.entity_type = 'job'
        and audit_log.entity_id = jobs.id
      join users as actor on actor.id = audit_log.actor_id
      where actor.role = 'moderator'
        and audit_log.action = any(${[...seasonModeratorCreditActions]}::text[])
    )
    select credited_moderators.name
    from credited_moderators
    where credited_moderators.name <> ''
    group by credited_moderators.name
    order by lower(credited_moderators.name), credited_moderators.name
  `);
  return rows.map((row) => String(row.name));
}

export async function getCurrentSeason(date = new Date()): Promise<SeasonRecord | undefined> {
  return resolveCurrentSeason(await listSeasons(), date);
}

export async function listPublishedJobs(filters: JobFilters = {}): Promise<PublicJobRecord[]> {
  const limit = clampPublicJobLimit(filters.limit);
  const offset = clampPublicJobOffset(filters.offset);
  if (shouldUseSampleData()) {
    return filterPublishedJobs(sampleJobs, filters, samplePublicJobFilterContext)
      .slice(offset, offset + limit)
      .map(toPublicJobRecord);
  }

  const seasonSlug = filters.seasonSlug?.trim() || null;
  const query = filters.q?.trim() || null;
  const types = filters.types ?? [];
  const regions = filters.regions ?? [];
  const tenureTracks = filters.tenureTracks ?? [];
  const researchClassifications = jobResearchClassificationValues(
    filters.researchClassifications ?? [],
  );
  const sort = filters.sort ?? publicJobsDefaultSort;
  const rows = await executeQueryWithDeadline("public.jobs", (sql) => {
    const researchFilterSql = publicJobResearchFilterSql(sql, researchClassifications);
    return sql`
    select
      jobs.id,
      jobs.slug,
      jobs.position_name,
      jobs.university_id,
      jobs.university,
      jobs.school_department,
      jobs.url,
      jobs.application_url,
      jobs.job_types,
      jobs.tenure_track,
      jobs.deadline,
      jobs.deadline_is_priority,
      jobs.posted_on,
      jobs.region,
      jobs.created_at,
      jobs.updated_at,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    ${researchFilterSql.join}
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.status = 'published'
      and (${seasonSlug}::text is null or seasons.slug = ${seasonSlug})
      and (
        ${query}::text is null
        or to_tsvector(
          'english',
          jobs.position_name || ' ' || jobs.university || ' ' || jobs.school_department || ' ' || jobs.region
            || ' ' || coalesce(jobs.job_types[1], '')
            || ' ' || coalesce(jobs.job_types[2], '')
            || ' ' || coalesce(jobs.job_types[3], '')
            || ' ' || coalesce(jobs.job_types[4], '')
            || ' ' || coalesce(jobs.job_types[5], '')
            || ' ' || coalesce(jobs.job_types[6], '')
        ) @@ websearch_to_tsquery('english', ${query})
      )
      and (${types.length} = 0 or jobs.job_types && ${types}::text[])
      and (${regions.length} = 0 or coalesce(universities.region, jobs.region) = any(${regions}::text[]))
      and (${tenureTracks.length} = 0 or jobs.tenure_track = any(${tenureTracks}::text[]))
      ${researchFilterSql.predicate}
    order by ${jobOrderByFragment(sql, sort)}
    limit ${limit}
    offset ${offset}
  `;
  });
  return rows.map(mapPublicJob);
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
    const matchingJobs = filterPublishedJobs(
      sampleJobs,
      { ...filters, seasonSlug },
      samplePublicJobFilterContext,
    );
    return {
      jobs: matchingJobs.slice(offset, offset + publicJobsPageSize).map(toPublicJobRecord),
      totalCount: matchingJobs.length,
    };
  }

  const normalizedSeasonSlug = seasonSlug.trim() || null;
  const query = filters.q?.trim() || null;
  const types = filters.types ?? [];
  const regions = filters.regions ?? [];
  const tenureTracks = filters.tenureTracks ?? [];
  const researchClassifications = jobResearchClassificationValues(
    filters.researchClassifications ?? [],
  );
  const sort = filters.sort ?? publicJobsDefaultSort;
  const rows = await executeQueryWithDeadline("public.jobs-page", (sql) => {
    const researchFilterSql = publicJobResearchFilterSql(sql, researchClassifications);
    return sql`
    select
      jobs.id,
      jobs.slug,
      jobs.position_name,
      jobs.university_id,
      jobs.university,
      jobs.school_department,
      jobs.url,
      jobs.application_url,
      jobs.job_types,
      jobs.tenure_track,
      jobs.deadline,
      jobs.deadline_is_priority,
      jobs.posted_on,
      jobs.region,
      jobs.created_at,
      jobs.updated_at,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name,
      count(*) over ()::integer as total_count
    from jobs
    join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    ${researchFilterSql.join}
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.status = 'published'
      and seasons.slug = ${normalizedSeasonSlug}
      and (
        ${query}::text is null
        or to_tsvector(
          'english',
          jobs.position_name || ' ' || jobs.university || ' ' || jobs.school_department || ' ' || jobs.region
            || ' ' || coalesce(jobs.job_types[1], '')
            || ' ' || coalesce(jobs.job_types[2], '')
            || ' ' || coalesce(jobs.job_types[3], '')
            || ' ' || coalesce(jobs.job_types[4], '')
            || ' ' || coalesce(jobs.job_types[5], '')
            || ' ' || coalesce(jobs.job_types[6], '')
        ) @@ websearch_to_tsquery('english', ${query})
      )
      and (${types.length} = 0 or jobs.job_types && ${types}::text[])
      and (${regions.length} = 0 or coalesce(universities.region, jobs.region) = any(${regions}::text[]))
      and (${tenureTracks.length} = 0 or jobs.tenure_track = any(${tenureTracks}::text[]))
      ${researchFilterSql.predicate}
    order by ${jobOrderByFragment(sql, sort)}
    limit ${publicJobsPageSize}
    offset ${offset}
  `;
  });

  let totalCount = Number(rows[0]?.total_count ?? 0);
  // A window count has no row to carry the total when a stale or hand-written
  // URL points beyond the last page. Preserve the repository contract in that
  // uncommon case without paying for a second filtered scan on valid pages.
  if (rows.length === 0 && offset > 0) {
    const countRows = await executeQueryWithDeadline("public.jobs-page-count", (sql) => {
      const researchFilterSql = publicJobResearchFilterSql(sql, researchClassifications);
      return sql`
      select count(*)::integer as total_count
      from jobs
      join seasons on seasons.id = jobs.season_id
      left join universities on universities.id = jobs.university_id
      ${researchFilterSql.join}
      where jobs.status = 'published'
        and seasons.slug = ${normalizedSeasonSlug}
        and (
          ${query}::text is null
          or to_tsvector(
            'english',
            jobs.position_name || ' ' || jobs.university || ' ' || jobs.school_department || ' ' || jobs.region
              || ' ' || coalesce(jobs.job_types[1], '')
              || ' ' || coalesce(jobs.job_types[2], '')
              || ' ' || coalesce(jobs.job_types[3], '')
              || ' ' || coalesce(jobs.job_types[4], '')
              || ' ' || coalesce(jobs.job_types[5], '')
              || ' ' || coalesce(jobs.job_types[6], '')
          ) @@ websearch_to_tsquery('english', ${query})
        )
        and (${types.length} = 0 or jobs.job_types && ${types}::text[])
        and (${regions.length} = 0 or coalesce(universities.region, jobs.region) = any(${regions}::text[]))
        and (${tenureTracks.length} = 0 or jobs.tenure_track = any(${tenureTracks}::text[]))
        ${researchFilterSql.predicate}
    `;
    });
    totalCount = Number(countRows[0]?.total_count ?? 0);
  }
  return {
    jobs: rows.map(mapPublicJob),
    totalCount,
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

  const normalizedQuery = query.trim();
  const prefixPattern = normalizedQuery ? `${normalizedQuery}%` : "%";
  const pattern = normalizedQuery ? `%${normalizedQuery}%` : "%";
  const rows = await executeQueryWithDeadline("public.university-options", (sql) => sql`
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
  `);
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

  const rows = await executeQueryWithDeadline("jobs.submission-university", (sql) => sql`
    select *
    from universities
    where id = ${universityId}
    limit 1
  `);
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

  const rows = await executeQueryWithDeadline("public.university-lookup", (sql) => sql`
    select universities.*
    from universities
    left join university_aliases on university_aliases.university_id = universities.id
    where lower(universities.name) = lower(${query})
      or lower(university_aliases.alias) = lower(${query})
    order by case when lower(universities.name) = lower(${query}) then 0 else 1 end
    limit 1
  `);
  return rows[0] ? mapUniversity(rows[0]) : undefined;
}

export async function listUniversitiesPage(
  filters: UniversityDirectoryFilters,
): Promise<UniversityDirectoryPage> {
  const page = normalizeCollectionPage(filters.page);
  const offset = (page - 1) * publicUniversitiesPageSize;
  if (shouldUseSampleData()) {
    return listSampleUniversitiesPage({ ...filters, page });
  }

  const query = filters.q.trim() || null;
  const searchPattern = query ? `%${query}%` : null;
  const research = filters.research;
  const researchCode = universityResearchFilterCode(research);
  const rows = await executeQueryWithDeadline("public.universities-page", (sql) => sql`
    with public_universities as materialized (
      select
        universities.id,
        universities.slug,
        universities.name,
        universities.region,
        universities.updated_at,
        count(jobs.id)::integer as published_job_count,
        count(distinct jobs.season_id)::integer as published_season_count,
        max(jobs.updated_at) as latest_job_updated_at
      from universities
      join jobs
        on jobs.university_id = universities.id
        and jobs.status = 'published'
      group by universities.id
    )
    select
      public_universities.*,
      greatest(
        public_universities.updated_at,
        public_universities.latest_job_updated_at,
        research_classification.updated_at,
        institutional_classification.updated_at
      ) as profile_updated_at,
      research_classification.classification_scheme as research_scheme,
      research_classification.edition_year as research_edition_year,
      research_classification.classification_code as research_code,
      research_classification.classification_label as research_label,
      research_classification.source_name as research_source_name,
      research_classification.metadata ->> 'sourceUrl' as research_source_url,
      research_classification.metadata ->> 'publishedOn' as research_published_on,
      research_classification.metadata ->> 'retrievedOn' as research_retrieved_on,
      research_classification.metadata ->> 'license' as research_license,
      institutional_classification.classification_scheme as institutional_scheme,
      institutional_classification.edition_year as institutional_edition_year,
      institutional_classification.classification_code as institutional_code,
      institutional_classification.classification_label as institutional_label,
      institutional_classification.source_name as institutional_source_name,
      institutional_classification.metadata ->> 'sourceUrl' as institutional_source_url,
      institutional_classification.metadata ->> 'publishedOn' as institutional_published_on,
      institutional_classification.metadata ->> 'retrievedOn' as institutional_retrieved_on,
      institutional_classification.metadata ->> 'license' as institutional_license,
      count(*) over ()::integer as total_count
    from public_universities
    left join lateral (
      select university_classifications.*, import_batches.source_name, import_batches.metadata
      from university_classifications
      join import_batches on import_batches.id = university_classifications.import_batch_id
      where university_classifications.university_id = public_universities.id
        and university_classifications.classification_scheme = 'carnegie_research'
      order by
        university_classifications.edition_year desc,
        university_classifications.updated_at desc,
        university_classifications.id
      limit 1
    ) as research_classification on true
    left join lateral (
      select university_classifications.*, import_batches.source_name, import_batches.metadata
      from university_classifications
      join import_batches on import_batches.id = university_classifications.import_batch_id
      where university_classifications.university_id = public_universities.id
        and university_classifications.classification_scheme = 'carnegie_institutional'
      order by
        university_classifications.edition_year desc,
        university_classifications.updated_at desc,
        university_classifications.id
      limit 1
    ) as institutional_classification on true
    where (
        ${query}::text is null
        or public_universities.name ilike ${searchPattern}
        or public_universities.region ilike ${searchPattern}
        or exists (
          select 1
          from university_aliases
          where university_aliases.university_id = public_universities.id
            and university_aliases.alias ilike ${searchPattern}
        )
      )
      and (
        ${research}::text is null
        or (
          ${research}::text = 'unavailable'
          and research_classification.classification_code is null
        )
        or (
          ${research}::text <> 'unavailable'
          and research_classification.classification_code = ${researchCode}
        )
      )
    order by
      lower(public_universities.name),
      public_universities.name,
      public_universities.id
    limit ${publicUniversitiesPageSize}
    offset ${offset}
  `);

  let totalCount = Number(rows[0]?.total_count ?? 0);
  if (rows.length === 0 && offset > 0) {
    const countRows = await executeQueryWithDeadline(
      "public.universities-page-count",
      (sql) => sql`
        with public_universities as materialized (
          select universities.id, universities.name, universities.region
          from universities
          where exists (
            select 1
            from jobs
            where jobs.university_id = universities.id
              and jobs.status = 'published'
          )
        )
        select count(*)::integer as total_count
        from public_universities
        left join lateral (
          select university_classifications.classification_code
          from university_classifications
          where university_classifications.university_id = public_universities.id
            and university_classifications.classification_scheme = 'carnegie_research'
          order by
            university_classifications.edition_year desc,
            university_classifications.updated_at desc,
            university_classifications.id
          limit 1
        ) as research_classification on true
        where (
            ${query}::text is null
            or public_universities.name ilike ${searchPattern}
            or public_universities.region ilike ${searchPattern}
            or exists (
              select 1
              from university_aliases
              where university_aliases.university_id = public_universities.id
                and university_aliases.alias ilike ${searchPattern}
            )
          )
          and (
            ${research}::text is null
            or (
              ${research}::text = 'unavailable'
              and research_classification.classification_code is null
            )
            or (
              ${research}::text <> 'unavailable'
              and research_classification.classification_code = ${researchCode}
            )
          )
      `,
    );
    totalCount = Number(countRows[0]?.total_count ?? 0);
  }

  return {
    universities: rows.map(mapUniversityDirectoryRecord),
    totalCount,
  };
}

export async function getUniversityProfileBySlug(
  slug: string,
): Promise<UniversityProfileRecord | undefined> {
  if (shouldUseSampleData()) {
    return getSampleUniversityProfileBySlug(slug);
  }

  const rows = await executeQueryWithDeadline("public.university-detail", (sql) => sql`
    select
      universities.id,
      universities.slug,
      universities.name,
      universities.website,
      universities.region,
      universities.updated_at,
      public_jobs.published_job_count,
      public_jobs.published_season_count,
      greatest(
        universities.updated_at,
        public_jobs.latest_job_updated_at,
        research_classification.updated_at,
        institutional_classification.updated_at
      ) as profile_updated_at,
      research_classification.classification_scheme as research_scheme,
      research_classification.edition_year as research_edition_year,
      research_classification.classification_code as research_code,
      research_classification.classification_label as research_label,
      research_classification.source_name as research_source_name,
      research_classification.metadata ->> 'sourceUrl' as research_source_url,
      research_classification.metadata ->> 'publishedOn' as research_published_on,
      research_classification.metadata ->> 'retrievedOn' as research_retrieved_on,
      research_classification.metadata ->> 'license' as research_license,
      institutional_classification.classification_scheme as institutional_scheme,
      institutional_classification.edition_year as institutional_edition_year,
      institutional_classification.classification_code as institutional_code,
      institutional_classification.classification_label as institutional_label,
      institutional_classification.source_name as institutional_source_name,
      institutional_classification.metadata ->> 'sourceUrl' as institutional_source_url,
      institutional_classification.metadata ->> 'publishedOn' as institutional_published_on,
      institutional_classification.metadata ->> 'retrievedOn' as institutional_retrieved_on,
      institutional_classification.metadata ->> 'license' as institutional_license
    from universities
    join lateral (
      select
        count(jobs.id)::integer as published_job_count,
        count(distinct jobs.season_id)::integer as published_season_count,
        max(jobs.updated_at) as latest_job_updated_at
      from jobs
      where jobs.university_id = universities.id
        and jobs.status = 'published'
    ) as public_jobs on public_jobs.published_job_count > 0
    left join lateral (
      select university_classifications.*, import_batches.source_name, import_batches.metadata
      from university_classifications
      join import_batches on import_batches.id = university_classifications.import_batch_id
      where university_classifications.university_id = universities.id
        and university_classifications.classification_scheme = 'carnegie_research'
      order by
        university_classifications.edition_year desc,
        university_classifications.updated_at desc,
        university_classifications.id
      limit 1
    ) as research_classification on true
    left join lateral (
      select university_classifications.*, import_batches.source_name, import_batches.metadata
      from university_classifications
      join import_batches on import_batches.id = university_classifications.import_batch_id
      where university_classifications.university_id = universities.id
        and university_classifications.classification_scheme = 'carnegie_institutional'
      order by
        university_classifications.edition_year desc,
        university_classifications.updated_at desc,
        university_classifications.id
      limit 1
    ) as institutional_classification on true
    where universities.slug = ${slug}
    limit 1
  `);
  return rows[0] ? mapUniversityProfileRecord(rows[0]) : undefined;
}

export async function listUniversityJobsPage(
  slug: string,
  requestedPage: number,
): Promise<UniversityJobsPage | undefined> {
  const page = normalizeCollectionPage(requestedPage);
  const offset = (page - 1) * publicUniversityJobsPageSize;
  if (shouldUseSampleData()) {
    return listSampleUniversityJobsPage(slug, page);
  }

  const rows = await executeQueryWithDeadline("public.university-jobs-page", (sql) => sql`
    select
      jobs.id,
      jobs.slug,
      jobs.position_name,
      jobs.university_id,
      jobs.university,
      jobs.school_department,
      jobs.url,
      jobs.application_url,
      jobs.job_types,
      jobs.tenure_track,
      jobs.deadline,
      jobs.deadline_is_priority,
      jobs.posted_on,
      jobs.region,
      jobs.created_at,
      jobs.updated_at,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name,
      count(*) over ()::integer as total_count
    from universities
    join jobs
      on jobs.university_id = universities.id
      and jobs.status = 'published'
    left join seasons on seasons.id = jobs.season_id
    left join users as submitters on submitters.id = jobs.submitted_by
    where universities.slug = ${slug}
    order by
      seasons.starts_on desc nulls last,
      seasons.slug desc nulls last,
      jobs.posted_on desc nulls last,
      jobs.created_at desc,
      jobs.id desc
    limit ${publicUniversityJobsPageSize}
    offset ${offset}
  `);

  if (rows.length > 0) {
    return {
      jobs: rows.map(mapPublicJob),
      totalCount: Number(rows[0].total_count),
    };
  }
  if (offset === 0) {
    return undefined;
  }

  const countRows = await executeQueryWithDeadline(
    "public.university-jobs-page-count",
    (sql) => sql`
      select count(jobs.id)::integer as total_count
      from universities
      join jobs
        on jobs.university_id = universities.id
        and jobs.status = 'published'
      where universities.slug = ${slug}
    `,
  );
  const totalCount = Number(countRows[0]?.total_count ?? 0);
  return totalCount > 0 ? { jobs: [], totalCount } : undefined;
}

export async function listSitemapUniversities(): Promise<UniversitySitemapRecord[]> {
  if (shouldUseSampleData()) {
    return sampleUniversities
      .map((university) => getSampleUniversityProfileBySlug(university.slug))
      .filter((university): university is UniversityProfileRecord => Boolean(university))
      .map(({ slug, updatedAt }) => ({ slug, updatedAt }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  }

  const rows = await executeQueryWithDeadline("public.university-sitemap", (sql) => sql`
    select
      universities.slug,
      greatest(
        universities.updated_at,
        max(jobs.updated_at),
        max(university_classifications.updated_at)
      ) as updated_at
    from universities
    join jobs
      on jobs.university_id = universities.id
      and jobs.status = 'published'
    left join university_classifications
      on university_classifications.university_id = universities.id
    group by universities.id
    order by universities.slug
  `);
  return rows.map((row) => ({
    slug: String(row.slug),
    updatedAt: asIso(row.updated_at),
  }));
}

export async function listPublishedUniversitySlugsByIds(
  universityIds: readonly string[],
): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(universityIds.filter(Boolean))].sort();
  if (uniqueIds.length === 0) {
    return {};
  }
  if (shouldUseSampleData()) {
    const result: Record<string, string> = {};
    for (const university of sampleUniversities) {
      if (
        uniqueIds.includes(university.id)
        && sampleJobs.some((job) => (
          job.status === "published" && job.universityId === university.id
        ))
      ) {
        result[university.id] = university.slug;
      }
    }
    return result;
  }

  const rows = await executeQueryWithDeadline("public.university-slugs", (sql) => sql`
    select universities.id, universities.slug
    from universities
    where universities.id = any(${uniqueIds}::uuid[])
      and exists (
        select 1
        from jobs
        where jobs.university_id = universities.id
          and jobs.status = 'published'
      )
    order by universities.id
  `);
  return Object.fromEntries(rows.map((row) => [String(row.id), String(row.slug)]));
}

export async function listModerationJobs(
  user: PublicUser,
  filters: ModerationJobFilters = {},
): Promise<ModerationJobRecord[]> {
  const sql = getSql();
  const globallyAuthorized = canModerateJobs(user.role);
  const query = filters.q?.trim() || null;
  const seasonSlug = filters.seasonSlug?.trim() || null;
  const status = filters.status ?? "active";
  const suggestionFilter = filters.suggestions ?? "any";
  const limit = clampPrivateListLimit(filters.limit);
  const offset = clampPrivateListOffset(filters.offset);
  const orderBy = jobOrderByFragment(sql, filters.sort ?? privateJobsDefaultSort);
  const rows = await sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      pending_suggestions.pending_count as pending_suggestion_count,
      pending_suggestions.oldest_submitted_at as oldest_pending_suggestion_at
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    left join lateral (
      select
        count(*)::integer as pending_count,
        min(job_edit_suggestions.submitted_at) as oldest_submitted_at
      from job_edit_suggestions
      where job_edit_suggestions.job_id = jobs.id
        and job_edit_suggestions.status = 'pending'
    ) as pending_suggestions on true
    where (
        (${status} = 'active' and jobs.status in ('pending', 'published'))
        or (${status} <> 'active' and jobs.status = ${status})
      )
      and (
        ${suggestionFilter} = 'any'
        or (
          ${suggestionFilter} = 'pending'
          and pending_suggestions.pending_count > 0
        )
        or (
          ${suggestionFilter} = 'none'
          and pending_suggestions.pending_count = 0
        )
      )
      and (
        ${query}::text is null
        or jobs.position_name ilike ${query ? `%${query}%` : null}
        or coalesce(universities.name, jobs.university) ilike ${query ? `%${query}%` : null}
        or jobs.school_department ilike ${query ? `%${query}%` : null}
        or jobs.url ilike ${query ? `%${query}%` : null}
        or jobs.application_url ilike ${query ? `%${query}%` : null}
      )
      and (${seasonSlug}::text is null or seasons.slug = ${seasonSlug})
      and (
        ${globallyAuthorized}
        or exists (
          select 1
          from season_moderators
          where season_moderators.user_id = ${user.id}
            and season_moderators.season_id = jobs.season_id
        )
      )
    order by ${orderBy}
    limit ${limit}
    offset ${offset}
  `;
  return rows.map((row) => ({
    ...mapJob(row),
    pendingSuggestionCount: Number(row.pending_suggestion_count ?? 0),
    ...(row.oldest_pending_suggestion_at
      ? { oldestPendingSuggestionAt: asIso(row.oldest_pending_suggestion_at) }
      : {}),
  }));
}

export function getModerationAttentionCounts(
  user: PublicUser,
): Promise<ModerationAttentionCounts> {
  return getModerationAttentionCountsForActor(user.id, user.role);
}

const getModerationAttentionCountsForActor = cache(
  async (
    userId: string,
    role: UserRole,
  ): Promise<ModerationAttentionCounts> => {
    const globallyAuthorized = canModerateJobs(role);
    const rows = await executeQueryWithDeadline(
      "moderation.attention-counts",
      (sql) => sql`
        with authorized_jobs as materialized (
          select jobs.id, jobs.status
          from jobs
          where jobs.status in ('pending', 'published')
            and (
              ${globallyAuthorized}
              or exists (
                select 1
                from season_moderators
                where season_moderators.user_id = ${userId}
                  and season_moderators.season_id = jobs.season_id
              )
            )
        )
        select
          count(*) filter (
            where authorized_jobs.status = 'pending'
          )::integer as pending_job_count,
          (
            select count(*)::integer
            from job_edit_suggestions
            join authorized_jobs as suggestion_jobs
              on suggestion_jobs.id = job_edit_suggestions.job_id
            where job_edit_suggestions.status = 'pending'
              and suggestion_jobs.status = 'published'
          ) as pending_suggestion_count
        from authorized_jobs
      `,
    );
    const row = rows[0];
    return {
      pendingJobs: Math.max(0, Number(row?.pending_job_count ?? 0)),
      pendingSuggestions: Math.max(
        0,
        Number(row?.pending_suggestion_count ?? 0),
      ),
    };
  },
);

export async function getModerationJobById(
  user: PublicUser,
  jobId: string,
): Promise<JobRecord | undefined> {
  const globallyAuthorized = canModerateJobs(user.role);
  const rows = await executeQueryWithDeadline("moderation.job-detail", (sql) => sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where jobs.id = ${jobId}
      and (
        ${globallyAuthorized}
        or exists (
          select 1
          from season_moderators
          where season_moderators.user_id = ${user.id}
            and season_moderators.season_id = jobs.season_id
        )
      )
    limit 1
  `);
  return rows[0] ? mapJob(rows[0]) : undefined;
}

export async function getSubmittedJobByIdForUser(
  userId: string,
  jobId: string,
): Promise<JobRecord | undefined> {
  const rows = await getSql()`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where jobs.id = ${jobId}
      and jobs.submitted_by = ${userId}
    limit 1
  `;
  return rows[0] ? mapJob(rows[0]) : undefined;
}

export async function listSubmittedJobsForUser(
  userId: string,
  options: PrivateJobListOptions = {},
): Promise<JobRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const sql = getSql();
  const limit = clampPrivateListLimit(options.limit);
  const offset = clampPrivateListOffset(options.offset);
  const orderBy = jobOrderByFragment(sql, options.sort ?? privateJobsDefaultSort);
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
    where jobs.submitted_by = ${userId}
    order by ${orderBy}
    limit ${limit}
    offset ${offset}
  `;
  return rows.map(mapJob);
}

export async function countSubmittedJobsForUser(userId: string): Promise<number> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return 0;
  }

  const rows = await getSql()`
    select count(*)::integer as count
    from jobs
    where submitted_by = ${userId}
  `;
  return Number(rows[0]?.count ?? 0);
}

export async function getPublishedJobBySlug(
  slug: string,
): Promise<PublicJobDetailRecord | undefined> {
  if (shouldUseSampleData()) {
    const job = sampleJobs.find((candidate) => candidate.slug === slug && candidate.status === "published");
    return job ? toPublicJobDetailRecord(job) : undefined;
  }

  return getPublishedJobBySlugFromDb(undefined, slug, "public.job-detail");
}

async function getPublishedJobBySlugFromDb(
  sql: SqlExecutor | undefined,
  slug: string,
  deadlineOperation?: string,
): Promise<PublicJobDetailRecord | undefined> {
  const createQuery = (querySql: SqlExecutor) => querySql`
    select
      jobs.id,
      jobs.slug,
      jobs.position_name,
      jobs.university_id,
      jobs.university,
      jobs.school_department,
      jobs.url,
      jobs.application_url,
      jobs.job_types,
      jobs.tenure_track,
      jobs.deadline,
      jobs.deadline_is_priority,
      jobs.posted_on,
      jobs.region,
      jobs.created_at,
      jobs.updated_at,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region,
      case when jobs.submitter_anonymous then null else submitters.name end as submitter_name,
      coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'kind', job_edit_history.edit_kind,
            'editedAt', job_edit_history.edited_at,
            'changes', job_edit_history.changes
          )
          order by job_edit_history.edited_at, job_edit_history.id
        )
        from job_edit_history
        where job_edit_history.job_id = jobs.id
      ), '[]'::jsonb) as edit_history
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    left join users as submitters on submitters.id = jobs.submitted_by
    where jobs.slug = ${slug}
      and jobs.status = 'published'
    limit 1
  `;
  const rows = deadlineOperation
    ? await executeQueryWithDeadline(deadlineOperation, (freshSql) => createQuery(freshSql))
    : await createQuery(sql ?? getSql());
  return rows[0] ? mapPublicJobDetail(rows[0]) : undefined;
}

export async function getJobById(jobId: string): Promise<JobRecord | undefined> {
  const rows = await executeQueryWithDeadline("jobs.submission-detail", (sql) => sql`
    select
      jobs.*,
      seasons.slug as season_slug,
      seasons.name as season_name,
      universities.name as university_name,
      universities.region as university_region
    from jobs
    left join seasons on seasons.id = jobs.season_id
    left join universities on universities.id = jobs.university_id
    where jobs.id = ${jobId}
    limit 1
  `);
  return rows[0] ? mapJob(rows[0]) : undefined;
}

export async function getExistingJobIdentities(seasonId: string | null): Promise<JobIdentity[]> {
  return hasDatabaseUrl()
    ? await listJobIdentitiesForSeasonFromDb(getSql(), seasonId)
    : shouldUseSampleData()
      ? sampleJobs.map(toJobIdentity)
      : [];
}

export async function insertJobSubmission(job: JobSubmissionResult): Promise<JobRecord> {
  return withFreshTransaction("jobs.submit", async (transaction) => {
    const seasonId = job.seasonId || null;
    await transaction`
      select pg_advisory_xact_lock(
        hashtextextended(
          'isjobs:job-submission:' || coalesce(${seasonId}::text, '<no-season>'),
          0
        )
      )
    `;

    const existingJobs = await listJobIdentitiesForSeasonFromDb(transaction, seasonId);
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
        application_url,
        canonical_url,
        job_types,
        tenure_track,
        deadline,
        deadline_is_priority,
        posted_on,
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
        ${job.applicationUrl},
        ${canonicalizeUrl(job.url)},
        ${job.type},
        ${job.tenureTrack},
        ${job.deadline || null},
        ${job.deadlineIsPriority},
        ${job.postedOn || null},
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
}): Promise<{ slug: string; seasonSlug: string }> {
  const sql = getSql();
  const transition = {
    approve: { expected: "pending", next: "published", audit: "job.approved" },
    reject: { expected: "pending", next: "rejected", audit: "job.rejected" },
    archive: { expected: "published", next: "archived", audit: "job.archived" },
    reopen: { expected: "rejected", next: "pending", audit: "job.reopened" },
    republish: { expected: "archived", next: "published", audit: "job.republished" },
  } satisfies Record<ModerationAction, { expected: JobStatus; next: JobStatus; audit: string }>;
  const { expected: expectedStatus, next: nextStatus, audit: auditAction } = transition[action];
  const recordsApproval = action === "approve" || action === "republish";
  const clearsApproval = action === "reopen";

  return sql.begin(async (transaction) => {
    const rows = await transaction`
      with active_actor as materialized (
        select actor.id, actor.role
        from users as actor
        where actor.id = ${actor.id}
          and actor.suspended_at is null
        for share of actor
      )
      update jobs
      set
        status = ${nextStatus},
        approved_by = case
          when ${recordsApproval} then ${actor.id}::uuid
          when ${clearsApproval} then null
          else approved_by
        end,
        approved_at = case
          when ${recordsApproval} then now()
          when ${clearsApproval} then null
          else approved_at
        end,
        updated_at = now()
      where jobs.id = ${jobId}
        and jobs.status = ${expectedStatus}
        and exists (
          select 1
          from active_actor as actor
          where actor.role in ('moderator', 'admin')
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = actor.id
                and season_moderators.season_id = jobs.season_id
            )
        )
      returning
        jobs.id,
        jobs.season_id,
        jobs.status,
        jobs.slug,
        (select seasons.slug from seasons where seasons.id = jobs.season_id) as season_slug
    `;
    if (!rows[0]) {
      throw new Error("Unable to moderate this job");
    }
    if (action === "archive") {
      await supersedePendingJobEditSuggestionsWith(
        transaction,
        actor.id,
        jobId,
        `job_${nextStatus}`,
      );
    }
    await addAuditLogWith(transaction, actor.id, auditAction, "job", jobId, {
      from: expectedStatus,
      to: nextStatus,
    });
    return {
      slug: String(rows[0].slug),
      seasonSlug: rows[0].season_slug ? String(rows[0].season_slug) : "",
    };
  });
}

export async function unpublishJobByActor({
  actor,
  jobId,
}: {
  actor: PublicUser;
  jobId: string;
}): Promise<{ slug: string; seasonSlug: string }> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      with active_actor as materialized (
        select actor.id, actor.role
        from users as actor
        where actor.id = ${actor.id}
          and actor.suspended_at is null
        for share of actor
      )
      update jobs
      set
        status = 'archived',
        updated_at = now()
      where jobs.id = ${jobId}
        and jobs.status = 'published'
        and exists (
          select 1
          from active_actor as actor
          where actor.role in ('moderator', 'admin')
            or jobs.submitted_by = actor.id
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = actor.id
                and season_moderators.season_id = jobs.season_id
            )
        )
      returning
        jobs.slug,
        (select seasons.slug from seasons where seasons.id = jobs.season_id) as season_slug
    `;
    if (!rows[0]) {
      const stateRows = await transaction`
        select status
        from jobs
        where id = ${jobId}
        limit 1
      `;
      if (!stateRows[0] || stateRows[0].status !== "published") {
        throw new Error("Published job not found");
      }
      throw new Error("Unable to unpublish this job");
    }
    await supersedePendingJobEditSuggestionsWith(
      transaction,
      actor.id,
      jobId,
      "job_archived",
    );
    await addAuditLogWith(transaction, actor.id, "job.archived", "job", jobId, {
      from: "published",
      to: "archived",
    });
    return {
      slug: String(rows[0].slug),
      seasonSlug: rows[0].season_slug ? String(rows[0].season_slug) : "",
    };
  });
}

export type UpdateJobResult = {
  slug: string;
  status: JobStatus;
  previousSeasonSlug: string;
  nextSeasonSlug: string;
  publishedJob?: PublicJobDetailRecord;
};

export type UpdateJobByActorArgs = {
  actor: PublicUser;
  jobId: string;
  input: JobEditInput | JobEditPatch;
  expectedStatus?: JobStatus;
};

export async function updateJobByModerator(
  args: UpdateJobByActorArgs,
): Promise<UpdateJobResult> {
  return withFreshTransaction("moderation.update-job", (transaction) =>
    updateJobByActorInTransaction(transaction, args),
  );
}

export async function updateJobByActorInTransaction(
  transaction: postgres.TransactionSql,
  {
    actor,
    jobId,
    input,
    expectedStatus,
    authorizationMode = "edit",
  }: UpdateJobByActorArgs & {
    authorizationMode?: "edit" | "moderation";
  },
): Promise<UpdateJobResult> {
    const targetRows = await transaction`
      with active_actor as materialized (
        select actor.id, actor.role
        from users as actor
        where actor.id = ${actor.id}
          and actor.suspended_at is null
        for share of actor
      )
      select jobs.*, seasons.slug as season_slug
      from jobs
      left join seasons on seasons.id = jobs.season_id
      where jobs.id = ${jobId}
        and (${expectedStatus ?? null}::text is null or jobs.status = ${expectedStatus ?? null})
        and exists (
          select 1
          from active_actor as actor
          where actor.role in ('moderator', 'admin')
            or (${authorizationMode === "edit"} and jobs.submitted_by = actor.id)
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = actor.id
                and season_moderators.season_id = jobs.season_id
            )
        )
      for update of jobs
    `;
    const target = targetRows[0];
    if (!target) {
      if (expectedStatus) {
        const stateRows = await transaction`
          select status
          from jobs
          where id = ${jobId}
          limit 1
        `;
        if (!stateRows[0] || stateRows[0].status !== expectedStatus) {
          throw new Error("Published job not found");
        }
      }
      throw new Error("Unable to edit this job");
    }

    const currentSeasonId = target.season_id ? String(target.season_id) : null;
    const currentUniversityId = target.university_id ? String(target.university_id) : null;
    const nextSeasonId = input.seasonId === undefined ? currentSeasonId : input.seasonId || null;
    const nextUniversityId =
      input.universityId === undefined ? currentUniversityId : input.universityId || null;
    if (nextSeasonId) {
      const seasonRows = await transaction`select id from seasons where id = ${nextSeasonId}`;
      if (!seasonRows[0]) {
        throw new Error("Unable to edit this job");
      }
    }
    let universityRows: postgres.Row[] = [];
    if (nextUniversityId) {
      universityRows = await transaction`
        select id, name, region
        from universities
        where id = ${nextUniversityId}
      `;
      if (!universityRows[0]) {
        throw new Error("Unable to edit this job");
      }
    }
    if (nextSeasonId !== currentSeasonId) {
      const moveRows = await transaction`
        select 1
        from users as actor
        where actor.id = ${actor.id}
          and actor.suspended_at is null
          and (
            actor.role in ('moderator', 'admin')
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = actor.id
                and season_moderators.season_id = ${nextSeasonId}
            )
          )
      `;
      if (!moveRows[0]) {
        throw new Error("You do not have permission to move this job to that season");
      }
    }

    const linkedUniversity = universityRows[0];
    if (
      linkedUniversity &&
      input.region !== undefined &&
      input.region !== linkedUniversity.region
    ) {
      throw new Error("The linked university determines this job's region");
    }
    const nextInput: JobEditInput = {
      seasonId: nextSeasonId ?? "",
      universityId: nextUniversityId ?? "",
      positionName: input.positionName ?? String(target.position_name),
      university: linkedUniversity
        ? String(linkedUniversity.name)
        : input.university ?? String(target.university),
      schoolDepartment: input.schoolDepartment ?? String(target.school_department ?? ""),
      url: input.url ?? String(target.url),
      applicationUrl: input.applicationUrl ?? String(target.application_url ?? ""),
      type: input.type ?? (target.job_types as JobEditInput["type"]),
      tenureTrack:
        input.tenureTrack ?? (target.tenure_track as JobEditInput["tenureTrack"]),
      deadline: input.deadline ?? asDate(target.deadline),
      deadlineIsPriority:
        input.deadlineIsPriority ?? Boolean(target.deadline_is_priority ?? false),
      postedOn: input.postedOn ?? asDate(target.posted_on),
      region: linkedUniversity
        ? (linkedUniversity.region as JobEditInput["region"])
        : input.region ?? (target.region as JobEditInput["region"]),
    };
    if (nextInput.deadlineIsPriority && !nextInput.deadline) {
      throw new Error("A priority deadline requires a deadline date");
    }

    await transaction`
      select pg_advisory_xact_lock(
        hashtextextended(
          'isjobs:job-submission:' || coalesce(${nextSeasonId}::text, '<no-season>'),
          0
        )
      )
    `;
    const existingJobs = (await listJobIdentitiesForSeasonFromDb(transaction, nextSeasonId))
      .filter((candidate) => candidate.id !== jobId);
    const duplicate = detectDuplicateJob(existingJobs, {
      seasonId: nextSeasonId,
      positionName: nextInput.positionName,
      university: nextInput.university,
      schoolDepartment: nextInput.schoolDepartment,
      url: nextInput.url,
    });
    if (duplicate) {
      throw new Error("This job appears to already exist in the public database");
    }

    const canonicalUrl = canonicalizeUrl(nextInput.url);
    const canonicalConflictRows = await transaction`
      select id
      from jobs
      where canonical_url = ${canonicalUrl}
        and season_id is not distinct from ${nextSeasonId}
        and id <> ${jobId}
      limit 1
    `;
    if (canonicalConflictRows[0]) {
      throw new Error("This job appears to already exist in the public database");
    }
    const currentUniversity =
      currentUniversityId === nextUniversityId && linkedUniversity
        ? String(linkedUniversity.name)
        : String(target.university);
    const currentRegion =
      currentUniversityId === nextUniversityId && linkedUniversity
        ? String(linkedUniversity.region)
        : String(target.region);
    const changedFields = [
      String(target.position_name) === nextInput.positionName ? null : "positionName",
      currentSeasonId === nextSeasonId ? null : "season",
      currentUniversityId === nextUniversityId ? null : "university",
      currentUniversity === nextInput.university ? null : "university",
      String(target.school_department ?? "") === nextInput.schoolDepartment ? null : "schoolDepartment",
      String(target.url) === nextInput.url ? null : "url",
      String(target.application_url ?? "") === nextInput.applicationUrl ? null : "applicationUrl",
      JSON.stringify(target.job_types ?? []) === JSON.stringify(nextInput.type) ? null : "type",
      target.tenure_track === nextInput.tenureTrack ? null : "tenureTrack",
      asDate(target.deadline) === nextInput.deadline ? null : "deadline",
      Boolean(target.deadline_is_priority ?? false) === nextInput.deadlineIsPriority
        ? null
        : "deadlineIsPriority",
      asDate(target.posted_on) === nextInput.postedOn ? null : "postedOn",
      currentRegion === nextInput.region ? null : "region",
    ].filter((field): field is string => Boolean(field));

    if (changedFields.length > 0) {
      await transaction`
        update jobs
        set
          position_name = ${nextInput.positionName},
          season_id = ${nextSeasonId},
          university_id = ${nextUniversityId},
          university = ${nextInput.university},
          school_department = ${nextInput.schoolDepartment},
          url = ${nextInput.url},
          application_url = ${nextInput.applicationUrl},
          canonical_url = ${canonicalUrl},
          job_types = ${nextInput.type},
          tenure_track = ${nextInput.tenureTrack},
          deadline = ${nextInput.deadline || null},
          deadline_is_priority = ${nextInput.deadlineIsPriority},
          posted_on = ${nextInput.postedOn || null},
          region = ${nextInput.region},
          updated_at = now()
        where id = ${jobId}
      `;
      await addAuditLogWith(transaction, actor.id, "job.updated", "job", jobId, {
        changedFields: [...new Set(changedFields)],
      });
    }

    const nextSeasonRows = nextSeasonId
      ? await transaction`select slug from seasons where id = ${nextSeasonId}`
      : [];
    const publishedJob =
      expectedStatus === "published"
        ? await getPublishedJobBySlugFromDb(transaction, String(target.slug))
        : undefined;
    if (expectedStatus === "published" && !publishedJob) {
      throw new Error("Unable to read the updated published job");
    }
    return {
      slug: String(target.slug),
      status: target.status as JobStatus,
      previousSeasonSlug: String(target.season_slug ?? ""),
      nextSeasonSlug: nextSeasonRows[0] ? String(nextSeasonRows[0].slug) : "",
      ...(publishedJob ? { publishedJob } : {}),
    };
}

export async function listAdminUsers(
  filters: AdminUserFilters = {},
): Promise<AdminUserSummary[]> {
  const query = filters.q?.trim() || null;
  const role = filters.role ?? null;
  const status = filters.status ?? null;
  const limit = clampPrivateListLimit(filters.limit);
  const offset = clampPrivateListOffset(filters.offset);
  const rows = await getSql()`
    select
      users.*,
      password_credentials.username as password_username,
      exists (
        select 1
        from passkey_credentials
        where passkey_credentials.user_id = users.id
      ) as has_passkey
    from users
    left join password_credentials on password_credentials.user_id = users.id
    where (
        ${query}::text is null
        or users.name ilike ${query ? `%${query}%` : null}
        or users.id::text ilike ${query ? `%${query}%` : null}
        or password_credentials.username ilike ${query ? `%${query}%` : null}
      )
      and (${role}::text is null or users.role = ${role})
      and (
        ${status}::text is null
        or (${status} = 'active' and users.suspended_at is null)
        or (${status} = 'suspended' and users.suspended_at is not null)
      )
    order by users.created_at desc, users.id desc
    limit ${limit}
    offset ${offset}
  `;
  return rows.map(mapAdminUserSummary);
}

export async function getAdminUserById(userId: string): Promise<AdminUserRecord | undefined> {
  const sql = getSql();
  const [userRows, grantRows] = await Promise.all([
    sql`
      select
        users.*,
        password_credentials.username as password_username,
        exists (
          select 1
          from passkey_credentials
          where passkey_credentials.user_id = users.id
        ) as has_passkey
      from users
      left join password_credentials on password_credentials.user_id = users.id
      where users.id = ${userId}
      limit 1
    `,
    sql`
      select
        season_moderators.season_id,
        seasons.slug as season_slug,
        seasons.name as season_name
      from season_moderators
      join seasons on seasons.id = season_moderators.season_id
      where season_moderators.user_id = ${userId}
      order by seasons.starts_on desc, seasons.slug desc
    `,
  ]);
  if (!userRows[0]) {
    return undefined;
  }
  return {
    ...mapAdminUserSummary(userRows[0]),
    seasonModeratorGrants: grantRows.map(mapModeratorSeasonGrant),
  };
}

export async function updateUserByAdmin({
  actorId,
  targetUserId,
  expectedUpdatedAt,
  name,
  role,
}: {
  actorId: string;
  targetUserId: string;
  expectedUpdatedAt: string;
  name: string;
  role: UserRole;
}): Promise<void> {
  await getSql().begin(async (transaction) => {
    await assertActiveAdminWith(transaction, actorId);
    const targetRows = await transaction`
      select *
      from users
      where id = ${targetUserId}
      for update
    `;
    const target = targetRows[0];
    if (!target) {
      throw new Error("User account was not found");
    }
    if (targetUserId === actorId && target.role !== role) {
      throw new Error("You cannot change your own administrator role");
    }
    if (asIso(target.updated_at) !== expectedUpdatedAt) {
      throw new Error("User account changed before this update completed. Refresh and try again.");
    }
    if (target.role === "admin" && role !== "admin") {
      await assertAnotherActiveAdminWith(transaction, targetUserId);
    }

    const changedFields = [
      String(target.name) === name ? null : "name",
      target.role === role ? null : "role",
    ].filter((field): field is string => Boolean(field));
    if (changedFields.length === 0) {
      return;
    }
    const rows = await transaction`
      update users
      set name = ${name}, role = ${role}, updated_at = now()
      where id = ${targetUserId}
        and date_trunc('milliseconds', updated_at) = ${expectedUpdatedAt}::timestamptz
      returning id
    `;
    if (!rows[0]) {
      throw new Error("User account changed before this update completed. Refresh and try again.");
    }
    await addAuditLogWith(transaction, actorId, "user.updated", "user", targetUserId, {
      changedFields,
      fromRole: target.role,
      toRole: role,
    });
  });
}

export async function setUserSuspensionByAdmin({
  actorId,
  targetUserId,
  expectedUpdatedAt,
  suspended,
}: {
  actorId: string;
  targetUserId: string;
  expectedUpdatedAt: string;
  suspended: boolean;
}): Promise<void> {
  await getSql().begin(async (transaction) => {
    await assertActiveAdminWith(transaction, actorId);
    const targetRows = await transaction`
      select *
      from users
      where id = ${targetUserId}
      for update
    `;
    const target = targetRows[0];
    if (!target) {
      throw new Error("User account was not found");
    }
    if (targetUserId === actorId) {
      throw new Error("You cannot suspend your own administrator account");
    }
    if (asIso(target.updated_at) !== expectedUpdatedAt) {
      throw new Error("User account changed before this update completed. Refresh and try again.");
    }
    if (Boolean(target.suspended_at) === suspended) {
      return;
    }
    if (suspended && target.role === "admin") {
      await assertAnotherActiveAdminWith(transaction, targetUserId);
    }

    const rows = await transaction`
      update users
      set suspended_at = ${suspended ? new Date() : null}, updated_at = now()
      where id = ${targetUserId}
        and date_trunc('milliseconds', updated_at) = ${expectedUpdatedAt}::timestamptz
      returning id
    `;
    if (!rows[0]) {
      throw new Error("User account changed before this update completed. Refresh and try again.");
    }
    if (suspended) {
      await transaction`delete from sessions where user_id = ${targetUserId}`;
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where user_id = ${targetUserId}
      `;
      await transaction`
        update oauth_refresh_tokens
        set revoked_at = coalesce(revoked_at, now())
        where user_id = ${targetUserId}
      `;
      await transaction`delete from oauth_authorization_codes where user_id = ${targetUserId}`;
      await transaction`delete from webauthn_challenges where pending_user_id = ${targetUserId}`;
    }
    await addAuditLogWith(
      transaction,
      actorId,
      suspended ? "user.suspended" : "user.reactivated",
      "user",
      targetUserId,
      { suspended },
    );
  });
}

export async function revokeUserSessionsByAdmin({
  actorId,
  targetUserId,
}: {
  actorId: string;
  targetUserId: string;
}): Promise<void> {
  await getSql().begin(async (transaction) => {
    await assertActiveAdminWith(transaction, actorId);
    const targetRows = await transaction`select id from users where id = ${targetUserId}`;
    if (!targetRows[0]) {
      throw new Error("User account was not found");
    }
    await transaction`delete from sessions where user_id = ${targetUserId}`;
    await addAuditLogWith(
      transaction,
      actorId,
      "user.sessions_revoked",
      "user",
      targetUserId,
      {},
    );
  });
}

export async function setSeasonModeratorGrantByAdmin({
  actorId,
  targetUserId,
  seasonId,
  granted,
}: {
  actorId: string;
  targetUserId: string;
  seasonId: string;
  granted: boolean;
}): Promise<void> {
  await getSql().begin(async (transaction) => {
    await assertActiveAdminWith(transaction, actorId);
    const targetRows = await transaction`select id from users where id = ${targetUserId}`;
    const seasonRows = await transaction`select id, slug from seasons where id = ${seasonId}`;
    if (!targetRows[0] || !seasonRows[0]) {
      throw new Error("User account or season was not found");
    }
    const changedRows = granted
      ? await transaction`
          insert into season_moderators (season_id, user_id)
          values (${seasonId}, ${targetUserId})
          on conflict do nothing
          returning season_id
        `
      : await transaction`
          delete from season_moderators
          where season_id = ${seasonId}
            and user_id = ${targetUserId}
          returning season_id
        `;
    if (!changedRows[0]) {
      return;
    }
    await addAuditLogWith(
      transaction,
      actorId,
      granted ? "user.season_moderator_granted" : "user.season_moderator_revoked",
      "user",
      targetUserId,
      { seasonId, seasonSlug: seasonRows[0].slug },
    );
  });
}

async function assertActiveAdminWith(transaction: SqlExecutor, actorId: string): Promise<void> {
  const rows = await transaction`
    select id
    from users
    where id = ${actorId}
      and role = 'admin'
      and suspended_at is null
    for share
  `;
  if (!rows[0]) {
    throw new Error("You do not have permission to manage user accounts");
  }
}

async function assertAnotherActiveAdminWith(
  transaction: SqlExecutor,
  excludedUserId: string,
): Promise<void> {
  const rows = await transaction`
    select id
    from users
    where role = 'admin'
      and suspended_at is null
      and id <> ${excludedUserId}
    limit 1
    for share
  `;
  if (!rows[0]) {
    throw new Error("At least one active administrator must remain");
  }
}

export async function findUserBySessionTokenHash(tokenHash: string): Promise<PublicUser | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const rows = await executeQueryWithDeadline("auth.session-user", (sql) => sql`
    select users.*
    from sessions
    join users on users.id = sessions.user_id
    where sessions.token_hash = ${tokenHash}
      and sessions.expires_at > now()
      and sessions.auth_generation = users.auth_generation
      and users.suspended_at is null
    limit 1
  `);
  return rows[0] ? mapUser(rows[0]) : undefined;
}

async function userHasSeasonModeratorGrantForRequest(userId: string): Promise<boolean> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return false;
  }

  const rows = await executeQueryWithDeadline("auth.season-moderator-grant", (sql) => sql`
    select 1
    from season_moderators
    where user_id = ${userId}
    limit 1
  `);
  return Boolean(rows[0]);
}

// The root and authenticated dashboard layouts render in parallel and may ask
// the same question. Keep the authorization result request-scoped so neither
// layout opens a duplicate database query.
export const userHasSeasonModeratorGrant = cache(userHasSeasonModeratorGrantForRequest);

export async function createPasskeyUser({
  id,
  name,
  credential,
}: {
  id: string;
  name: string;
  credential: NewPasskeyCredential;
}): Promise<PublicUser> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const rows = await transaction`
      insert into users (id, name)
      values (${id}, ${name})
      returning *
    `;
    await transaction`
      insert into passkey_credentials (
        credential_id,
        user_id,
        display_name,
        public_key,
        counter,
        transports,
        device_type,
        backed_up
      )
      values (
        ${credential.id},
        ${id},
        ${credential.name},
        ${credential.publicKey},
        ${credential.counter},
        ${credential.transports},
        ${credential.deviceType},
        ${credential.backedUp}
      )
    `;
    return mapUser(rows[0]);
  });
}

export async function insertPasskeyCredentialForUser({
  userId,
  expectedAuthGeneration,
  maximumPasskeys,
  credential,
}: {
  userId: string;
  expectedAuthGeneration: number;
  maximumPasskeys: number;
  credential: NewPasskeyCredential;
}): Promise<PasskeyAdditionResult> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const users = await transaction`
      select id
      from users
      where id = ${userId}
        and suspended_at is null
        and auth_generation = ${expectedAuthGeneration}
      for update
    `;
    if (!users[0]) {
      return { status: "account-changed" };
    }

    const counts = await transaction`
      select count(*)::integer as passkey_count
      from passkey_credentials
      where user_id = ${userId}
    `;
    if (Number(counts[0]?.passkey_count) >= maximumPasskeys) {
      return { status: "limit-reached" };
    }

    await transaction`
      insert into passkey_credentials (
        credential_id,
        user_id,
        display_name,
        public_key,
        counter,
        transports,
        device_type,
        backed_up
      )
      values (
        ${credential.id},
        ${userId},
        ${credential.name},
        ${credential.publicKey},
        ${credential.counter},
        ${credential.transports},
        ${credential.deviceType},
        ${credential.backedUp}
      )
    `;
    const generations = await transaction`
      update users
      set auth_generation = auth_generation + 1
      where id = ${userId}
      returning auth_generation
    `;
    await transaction`
      delete from sessions
      where user_id = ${userId}
    `;
    return {
      status: "added",
      authGeneration: Number(generations[0].auth_generation),
    };
  });
}

export async function createPasswordUser({
  name,
  username,
  passwordHash,
}: {
  name: string;
  username: string;
  passwordHash: string;
}): Promise<PublicUser> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const rows = await transaction`
      insert into users (name)
      values (${name})
      returning *
    `;
    await transaction`
      insert into password_credentials (user_id, username, password_hash)
      values (${String(rows[0].id)}, ${username}, ${passwordHash})
    `;
    return mapUser(rows[0]);
  });
}

export async function insertPasswordCredentialForUser({
  userId,
  expectedAuthGeneration,
  username,
  passwordHash,
}: {
  userId: string;
  expectedAuthGeneration: number;
  username: string;
  passwordHash: string;
}): Promise<number | null> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const users = await transaction`
      select id
      from users
      where id = ${userId}
        and suspended_at is null
        and auth_generation = ${expectedAuthGeneration}
      for update
    `;
    if (!users[0]) {
      return null;
    }

    await transaction`
      insert into password_credentials (user_id, username, password_hash)
      values (${userId}, ${username}, ${passwordHash})
    `;
    const generations = await transaction`
      update users
      set auth_generation = auth_generation + 1
      where id = ${userId}
      returning auth_generation
    `;
    await transaction`
      delete from sessions
      where user_id = ${userId}
    `;
    return Number(generations[0].auth_generation);
  });
}

export async function getAccountCredentialSummary(
  userId: string,
): Promise<AccountCredentialSummary> {
  const sql = getSql();
  const rows = await sql`
    select
      exists (
        select 1
        from passkey_credentials
        where passkey_credentials.user_id = ${userId}
      ) as has_passkey,
      (
        select password_credentials.username
        from password_credentials
        where password_credentials.user_id = ${userId}
      ) as password_username
  `;
  return {
    hasPasskey: Boolean(rows[0]?.has_passkey),
    passwordUsername: rows[0]?.password_username
      ? String(rows[0].password_username)
      : null,
  };
}

export async function listPasskeyCredentialsForUser(
  userId: string,
): Promise<PasskeyCredentialSummary[]> {
  const rows = await getSql()`
    select
      passkey_credentials.credential_id,
      passkey_credentials.display_name,
      passkey_credentials.device_type,
      passkey_credentials.backed_up,
      passkey_credentials.last_used_at,
      passkey_credentials.created_at
    from passkey_credentials
    join users on users.id = passkey_credentials.user_id
    where passkey_credentials.user_id = ${userId}
      and users.suspended_at is null
    order by passkey_credentials.created_at, passkey_credentials.credential_id
  `;
  return rows.map(mapPasskeyCredentialSummary);
}

export async function listPasskeyCredentialDescriptorsForUser(
  userId: string,
): Promise<PasskeyCredentialDescriptor[]> {
  const rows = await getSql()`
    select passkey_credentials.credential_id, passkey_credentials.transports
    from passkey_credentials
    join users on users.id = passkey_credentials.user_id
    where passkey_credentials.user_id = ${userId}
      and users.suspended_at is null
    order by passkey_credentials.created_at, passkey_credentials.credential_id
  `;
  return rows.map((row) => ({
    id: String(row.credential_id),
    transports: (row.transports ?? []) as PasskeyCredentialDescriptor["transports"],
  }));
}

export async function revokePasskeyCredentialForUser({
  userId,
  credentialId,
  expectedAuthGeneration,
}: {
  userId: string;
  credentialId: string;
  expectedAuthGeneration: number;
}): Promise<PasskeyRevocationResult> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const users = await transaction`
      select id
      from users
      where id = ${userId}
        and suspended_at is null
        and auth_generation = ${expectedAuthGeneration}
      for update
    `;
    if (!users[0]) {
      return { status: "account-changed" };
    }

    const rows = await transaction`
      select
        exists (
          select 1
          from passkey_credentials
          where user_id = ${userId}
            and credential_id = ${credentialId}
        ) as owns_credential,
        (
          select count(*)::integer
          from passkey_credentials
          where user_id = ${userId}
        ) as passkey_count,
        exists (
          select 1
          from password_credentials
          where user_id = ${userId}
        ) as has_password
    `;
    if (!rows[0]?.owns_credential) {
      return { status: "not-found" };
    }
    if (!rows[0].has_password && Number(rows[0].passkey_count) <= 1) {
      return { status: "last-sign-in-method" };
    }

    const deleted = await transaction`
      delete from passkey_credentials
      where user_id = ${userId}
        and credential_id = ${credentialId}
      returning credential_id
    `;
    if (!deleted[0]) {
      return { status: "not-found" };
    }
    const generations = await transaction`
      update users
      set auth_generation = auth_generation + 1
      where id = ${userId}
      returning auth_generation
    `;
    await transaction`
      delete from sessions
      where user_id = ${userId}
    `;
    return {
      status: "revoked",
      authGeneration: Number(generations[0].auth_generation),
    };
  });
}

export async function updateUserDisplayName(userId: string, name: string): Promise<void> {
  const rows = await getSql()`
    update users
    set name = ${name}, updated_at = now()
    where id = ${userId}
    returning id
  `;
  if (!rows[0]) {
    throw new Error("Unable to update account");
  }
}

export async function getTrackerTitlePreferenceForUser(
  userId: string,
): Promise<TrackerTitlePreference> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return "job";
  }

  const rows = await executeQueryWithDeadline("tracker.title-preference", (sql) => sql`
    select tracker_title_preference
    from users
    where id = ${userId}
    limit 1
  `);
  if (!rows[0]) {
    throw new Error("Account not found");
  }

  const storedPreference = String(rows[0].tracker_title_preference);
  const preference = trackerTitlePreferences.find(
    (candidate) => candidate === storedPreference,
  );
  if (!preference) {
    throw new Error("Unsupported tracker title preference");
  }
  return preference;
}

export async function updateTrackerTitlePreferenceForUser(
  userId: string,
  preference: TrackerTitlePreference,
): Promise<void> {
  const rows = await getSql()`
    update users
    set tracker_title_preference = ${preference}, updated_at = now()
    where id = ${userId}
    returning id
  `;
  if (!rows[0]) {
    throw new Error("Unable to update account");
  }
}

export async function findPasswordCredentialByUsername(
  username: string,
): Promise<PasswordCredentialWithUser | undefined> {
  const sql = getSql();
  const rows = await sql`
    select
      password_credentials.user_id,
      password_credentials.username,
      password_credentials.password_hash,
      password_credentials.created_at as credential_created_at,
      password_credentials.updated_at as credential_updated_at,
      users.auth_generation,
      users.name as user_name,
      users.role as user_role,
      users.created_at as user_created_at,
      users.updated_at as user_updated_at
    from password_credentials
    join users on users.id = password_credentials.user_id
    where password_credentials.username = ${username}
      and users.suspended_at is null
    limit 1
  `;
  return rows[0] ? mapPasswordCredentialWithUser(rows[0]) : undefined;
}

export async function findPasswordCredentialForUser(
  userId: string,
): Promise<PasswordCredentialWithUser | undefined> {
  const sql = getSql();
  const rows = await sql`
    select
      password_credentials.user_id,
      password_credentials.username,
      password_credentials.password_hash,
      password_credentials.created_at as credential_created_at,
      password_credentials.updated_at as credential_updated_at,
      users.auth_generation,
      users.name as user_name,
      users.role as user_role,
      users.created_at as user_created_at,
      users.updated_at as user_updated_at
    from password_credentials
    join users on users.id = password_credentials.user_id
    where password_credentials.user_id = ${userId}
      and users.suspended_at is null
    limit 1
  `;
  return rows[0] ? mapPasswordCredentialWithUser(rows[0]) : undefined;
}

export async function replacePasswordCredentialForUser({
  userId,
  expectedAuthGeneration,
  currentPasswordHash,
  passwordHash,
}: {
  userId: string;
  expectedAuthGeneration: number;
  currentPasswordHash: string;
  passwordHash: string;
}): Promise<number | null> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const users = await transaction`
      select id
      from users
      where id = ${userId}
        and suspended_at is null
        and auth_generation = ${expectedAuthGeneration}
      for update
    `;
    if (!users[0]) {
      return null;
    }

    const updated = await transaction`
      update password_credentials
      set password_hash = ${passwordHash}, updated_at = now()
      where user_id = ${userId}
        and password_hash = ${currentPasswordHash}
      returning user_id
    `;
    if (!updated[0]) {
      return null;
    }

    const generations = await transaction`
      update users
      set auth_generation = auth_generation + 1
      where id = ${userId}
      returning auth_generation
    `;
    await transaction`
      delete from sessions
      where user_id = ${userId}
    `;
    return Number(generations[0].auth_generation);
  });
}

export async function findPasskeyCredential(
  credentialId: string,
): Promise<PasskeyCredentialWithUser | undefined> {
  const sql = getSql();
  const rows = await sql`
    select
      passkey_credentials.*,
      users.auth_generation,
      users.name as user_name,
      users.role as user_role,
      users.created_at as user_created_at,
      users.updated_at as user_updated_at
    from passkey_credentials
    join users on users.id = passkey_credentials.user_id
    where passkey_credentials.credential_id = ${credentialId}
      and users.suspended_at is null
    limit 1
  `;
  return rows[0] ? mapPasskeyCredentialWithUser(rows[0]) : undefined;
}

export async function updatePasskeyCredential({
  credentialId,
  userId,
  expectedCounter,
  counter,
  backedUp,
}: {
  credentialId: string;
  userId: string;
  expectedCounter: number;
  counter: number;
  backedUp: boolean;
}): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`
    update passkey_credentials
    set
      counter = ${counter},
      backed_up = ${backedUp},
      last_used_at = now(),
      updated_at = now()
    where credential_id = ${credentialId}
      and user_id = ${userId}
      and counter = ${expectedCounter}
    returning credential_id
  `;
  return Boolean(rows[0]);
}

export async function storeWebAuthnChallenge({
  tokenHash,
  challenge,
  ceremony,
  pendingUserId,
  pendingName,
  pendingAuthGeneration = null,
  returnTo,
  expiresAt,
}: {
  tokenHash: string;
  challenge: string;
  ceremony: WebAuthnCeremony;
  pendingUserId: string | null;
  pendingName: string | null;
  pendingAuthGeneration?: number | null;
  returnTo: string;
  expiresAt: Date;
}): Promise<void> {
  const sql = getSql();
  const rows = await sql`
    with expired_challenges as (
      select token_hash
      from webauthn_challenges
      where expires_at <= now()
        and token_hash <> ${tokenHash}
      order by expires_at
      limit ${expiredRowCleanupBatchSize}
      for update skip locked
    ), deleted_expired_challenges as (
      delete from webauthn_challenges
      using expired_challenges
      where webauthn_challenges.token_hash = expired_challenges.token_hash
    )
    insert into webauthn_challenges (
      token_hash,
      challenge,
      ceremony,
      pending_user_id,
      pending_name,
      pending_auth_generation,
      return_to,
      expires_at
    )
    select
      ${tokenHash},
      ${challenge},
      ${ceremony},
      ${pendingUserId},
      ${pendingName},
      ${pendingAuthGeneration},
      ${returnTo},
      ${expiresAt}
    where ${pendingUserId}::uuid is null
      or not exists (
        select 1
        from users
        where users.id = ${pendingUserId}
      )
      or exists (
        select 1
        from users
        where users.id = ${pendingUserId}
          and users.suspended_at is null
          and (
            ${pendingAuthGeneration}::bigint is null
            or users.auth_generation = ${pendingAuthGeneration}
          )
        for share of users
      )
    returning token_hash
  `;
  if (!rows[0]) {
    throw new Error("Unable to create passkey ceremony");
  }
}

export async function consumeWebAuthnChallenge(
  tokenHash: string,
  ceremony: WebAuthnCeremony,
): Promise<WebAuthnChallengeRecord | undefined> {
  const sql = getSql();
  const rows = await sql`
    delete from webauthn_challenges
    where token_hash = ${tokenHash}
      and ceremony = ${ceremony}
      and expires_at > now()
    returning *
  `;
  return rows[0] ? mapWebAuthnChallenge(rows[0]) : undefined;
}

export async function createSession({
  userId,
  tokenHash,
  expiresAt,
  expectedAuthGeneration = null,
}: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  expectedAuthGeneration?: number | null;
}): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`
    with expired_sessions as (
      select id
      from sessions
      where expires_at <= now()
        and token_hash <> ${tokenHash}
      order by expires_at
      limit ${expiredRowCleanupBatchSize}
      for update skip locked
    ), deleted_expired_sessions as (
      delete from sessions
      using expired_sessions
      where sessions.id = expired_sessions.id
    )
    insert into sessions (user_id, token_hash, auth_generation, expires_at)
    select users.id, ${tokenHash}, users.auth_generation, ${expiresAt}
    from users
    where users.id = ${userId}
      and users.suspended_at is null
      and (
        ${expectedAuthGeneration}::bigint is null
        or users.auth_generation = ${expectedAuthGeneration}
      )
    for share of users
    returning id
  `;
  return Boolean(rows[0]);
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
    with stale_rate_limits as (
      select rate_key
      from auth_rate_limits
      where updated_at <= now() - interval '24 hours'
        and rate_key <> ${key}
      order by updated_at
      limit ${expiredRowCleanupBatchSize}
      for update skip locked
    ), deleted_stale_rate_limits as (
      delete from auth_rate_limits
      using stale_rate_limits
      where auth_rate_limits.rate_key = stale_rate_limits.rate_key
    )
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

export async function deleteAuthRateLimit(key: string): Promise<void> {
  const sql = getSql();
  await sql`
    delete from auth_rate_limits
    where rate_key = ${key}
  `;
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

export async function listApiTokensForUser(userId: string): Promise<ApiTokenRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const rows = await getSql()`
    select *
    from (
      select distinct on (credential_key) *
      from (
        select
          api_tokens.*,
          case
            when token_kind = 'oauth_access' then oauth_refresh_family_id::text
            else id::text
          end as credential_key
        from api_tokens
        where user_id = ${userId}
      ) keyed_credentials
      order by credential_key, created_at desc
    ) latest_credentials
    order by created_at desc
  `;
  return rows.map(mapApiToken);
}

export async function insertApiToken({
  userId,
  name,
  tokenHash,
  tokenPrefix,
  scopes,
  expiresAt,
}: {
  userId: string;
  name: string;
  tokenHash: string;
  tokenPrefix: string;
  scopes: ApiScope[];
  expiresAt: Date;
}): Promise<ApiTokenRecord> {
  const sql = getSql();
  return sql.begin(async (transaction) => {
    const rows = await transaction`
      insert into api_tokens (
        user_id, name, token_hash, token_prefix, token_kind, scopes,
        oauth_client_id, resource, expires_at
      )
      select
        users.id, ${name}, ${tokenHash}, ${tokenPrefix}, 'personal', ${scopes},
        null, null, ${expiresAt}
      from users
      where users.id = ${userId}
        and users.suspended_at is null
      for share of users
      returning *
    `;
    if (!rows[0]) {
      throw new Error("Unable to create API token");
    }
    await addAuditLogWith(transaction, userId, "api_token.created", "api_token", String(rows[0].id), {
      scopes,
      expiresAt: expiresAt.toISOString(),
    });
    return mapApiToken(rows[0]);
  });
}

export async function findApiTokenByHash(tokenHash: string): Promise<ApiTokenWithUser | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const rows = await getSql()`
    with active_token as materialized (
      select
        api_tokens.*,
        users.name as user_name,
        users.role as user_role,
        users.created_at as user_created_at,
        users.updated_at as user_updated_at
      from api_tokens
      join users on users.id = api_tokens.user_id
      where api_tokens.token_hash = ${tokenHash}
        and api_tokens.revoked_at is null
        and api_tokens.expires_at > now()
        and users.suspended_at is null
      limit 1
    ), touched_token as (
      update api_tokens
      set last_used_at = now()
      where id = (select id from active_token)
        and (last_used_at is null or last_used_at < now() - interval '5 minutes')
      returning id
    )
    select active_token.*
    from active_token
    left join touched_token on touched_token.id = active_token.id
  `;
  return rows[0] ? mapApiTokenWithUser(rows[0]) : undefined;
}

export async function revokeApiToken(tokenId: string, userId: string): Promise<boolean> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      select id, token_kind, oauth_refresh_family_id
      from api_tokens
      where id = ${tokenId}
        and user_id = ${userId}
      for update
    `;
    if (!rows[0]) {
      return false;
    }
    if (rows[0].token_kind === "oauth_access" && rows[0].oauth_refresh_family_id) {
      await transaction`
        update oauth_refresh_tokens
        set revoked_at = coalesce(revoked_at, now())
        where family_id = ${rows[0].oauth_refresh_family_id}
          and user_id = ${userId}
      `;
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where oauth_refresh_family_id = ${rows[0].oauth_refresh_family_id}
          and user_id = ${userId}
      `;
    } else {
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where id = ${tokenId}
          and user_id = ${userId}
      `;
    }
    await addAuditLogWith(
      transaction,
      userId,
      rows[0].token_kind === "oauth_access" ? "oauth_grant.revoked" : "api_token.revoked",
      "api_token",
      tokenId,
      {},
    );
    return true;
  });
}

export async function revokeApiTokenByHash(
  tokenHash: string,
  oauthClientId: string,
): Promise<boolean> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      select id, token_kind, oauth_refresh_family_id
      from api_tokens
      where token_hash = ${tokenHash}
        and token_kind = 'oauth_access'
        and oauth_client_id = ${oauthClientId}
      for update
    `;
    if (!rows[0]) {
      return false;
    }
    if (rows[0].token_kind === "oauth_access" && rows[0].oauth_refresh_family_id) {
      await transaction`
        update oauth_refresh_tokens
        set revoked_at = coalesce(revoked_at, now())
        where family_id = ${rows[0].oauth_refresh_family_id}
      `;
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where oauth_refresh_family_id = ${rows[0].oauth_refresh_family_id}
      `;
    } else {
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where id = ${rows[0].id}
      `;
    }
    return true;
  });
}

export async function findOAuthClient(clientId: string): Promise<OAuthClientRecord | undefined> {
  const rows = await getSql()`
    select *
    from oauth_clients
    where client_id = ${clientId}
    limit 1
  `;
  return rows[0] ? mapOAuthClient(rows[0]) : undefined;
}

export async function insertOAuthClient({
  clientId,
  clientName,
  redirectUris,
}: {
  clientId: string;
  clientName: string;
  redirectUris: string[];
}): Promise<OAuthClientRecord> {
  const rows = await getSql()`
    insert into oauth_clients (client_id, client_name, redirect_uris)
    values (${clientId}, ${clientName}, ${redirectUris})
    returning *
  `;
  return mapOAuthClient(rows[0]);
}

export async function insertOAuthAuthorizationCode({
  codeHash,
  clientId,
  userId,
  redirectUri,
  codeChallenge,
  scopes,
  resource,
  expiresAt,
}: {
  codeHash: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: ApiScope[];
  resource: string;
  expiresAt: Date;
}): Promise<void> {
  const sql = getSql();
  const rows = await sql`
    with expired_authorization_codes as (
      select code_hash
      from oauth_authorization_codes
      where expires_at <= now()
        and code_hash <> ${codeHash}
      order by expires_at
      limit ${expiredRowCleanupBatchSize}
      for update skip locked
    ), deleted_expired_authorization_codes as (
      delete from oauth_authorization_codes
      using expired_authorization_codes
      where oauth_authorization_codes.code_hash = expired_authorization_codes.code_hash
    )
    insert into oauth_authorization_codes (
      code_hash, client_id, user_id, redirect_uri, code_challenge,
      scopes, resource, expires_at
    )
    select
      ${codeHash}, ${clientId}, users.id, ${redirectUri}, ${codeChallenge},
      ${scopes}, ${resource}, ${expiresAt}
    from users
    where users.id = ${userId}
      and users.suspended_at is null
    for share of users
    returning code_hash
  `;
  if (!rows[0]) {
    throw new Error("Unable to create authorization grant");
  }
}

export async function exchangeOAuthAuthorizationCode({
  codeHash,
  clientId,
  clientName,
  redirectUri,
  codeChallenge,
  requestedResource,
  accessTokenHash,
  accessTokenPrefix,
  accessExpiresAt,
  refreshTokenHash,
  refreshFamilyId,
  refreshExpiresAt,
}: {
  codeHash: string;
  clientId: string;
  clientName: string;
  redirectUri?: string;
  codeChallenge: string;
  requestedResource?: string;
  accessTokenHash: string;
  accessTokenPrefix: string;
  accessExpiresAt: Date;
  refreshTokenHash: string;
  refreshFamilyId: string;
  refreshExpiresAt: Date;
}): Promise<OAuthAuthorizationCodeRecord | undefined> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      with active_code as materialized (
        select oauth_authorization_codes.code_hash
        from oauth_authorization_codes
        join users on users.id = oauth_authorization_codes.user_id
        where oauth_authorization_codes.code_hash = ${codeHash}
          and oauth_authorization_codes.client_id = ${clientId}
          and users.suspended_at is null
          and (${redirectUri ?? null}::text is null or oauth_authorization_codes.redirect_uri = ${redirectUri ?? null})
          and oauth_authorization_codes.code_challenge = ${codeChallenge}
          and oauth_authorization_codes.expires_at > now()
          and (${requestedResource ?? null}::text is null or oauth_authorization_codes.resource = ${requestedResource ?? null})
        for update of oauth_authorization_codes
        for share of users
      )
      delete from oauth_authorization_codes
      using active_code
      where oauth_authorization_codes.code_hash = active_code.code_hash
      returning oauth_authorization_codes.*
    `;
    if (!rows[0]) {
      return undefined;
    }
    const grant = mapOAuthAuthorizationCode(rows[0]);
    await transaction`
      insert into api_tokens (
        user_id, name, token_hash, token_prefix, token_kind, scopes,
        oauth_client_id, oauth_refresh_family_id, resource, expires_at
      )
      values (
        ${grant.userId}, ${oauthAccessTokenName(clientName)}, ${accessTokenHash}, ${accessTokenPrefix},
        'oauth_access', ${grant.scopes}, ${clientId}, ${refreshFamilyId},
        ${grant.resource}, ${accessExpiresAt}
      )
    `;
    await transaction`
      insert into oauth_refresh_tokens (
        token_hash, family_id, client_id, user_id, scopes, resource, expires_at
      )
      values (
        ${refreshTokenHash}, ${refreshFamilyId}, ${clientId}, ${grant.userId},
        ${grant.scopes}, ${grant.resource}, ${refreshExpiresAt}
      )
    `;
    return grant;
  });
}

export async function rotateOAuthRefreshToken({
  currentTokenHash,
  clientId,
  requestedScopes,
  requestedResource,
  accessTokenHash,
  accessTokenPrefix,
  accessExpiresAt,
  refreshTokenHash,
  refreshExpiresAt,
}: {
  currentTokenHash: string;
  clientId: string;
  requestedScopes?: ApiScope[];
  requestedResource?: string;
  accessTokenHash: string;
  accessTokenPrefix: string;
  accessExpiresAt: Date;
  refreshTokenHash: string;
  refreshExpiresAt: Date;
}): Promise<OAuthRefreshTokenRecord | undefined> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      select oauth_refresh_tokens.*, oauth_clients.client_name
      from oauth_refresh_tokens
      join oauth_clients on oauth_clients.client_id = oauth_refresh_tokens.client_id
      join users on users.id = oauth_refresh_tokens.user_id
      where token_hash = ${currentTokenHash}
        and users.suspended_at is null
      for update
    `;
    if (!rows[0] || String(rows[0].client_id) !== clientId) {
      return undefined;
    }

    const current = mapOAuthRefreshToken(rows[0]);
    if (current.revokedAt) {
      await transaction`
        update oauth_refresh_tokens
        set revoked_at = coalesce(revoked_at, now())
        where family_id = ${current.familyId}
      `;
      await transaction`
        update api_tokens
        set revoked_at = coalesce(revoked_at, now())
        where oauth_client_id = ${clientId}
          and user_id = ${current.userId}
          and oauth_refresh_family_id = ${current.familyId}
      `;
      return undefined;
    }
    if (new Date(current.expiresAt).getTime() <= Date.now()) {
      await transaction`
        update oauth_refresh_tokens set revoked_at = now() where token_hash = ${currentTokenHash}
      `;
      return undefined;
    }
    if (requestedResource && requestedResource !== current.resource) {
      return undefined;
    }

    const scopes = requestedScopes ?? current.scopes;
    if (scopes.some((scope) => !current.scopes.includes(scope))) {
      return undefined;
    }

    await transaction`
      update oauth_refresh_tokens
      set revoked_at = now(), replaced_by_hash = ${refreshTokenHash}
      where token_hash = ${currentTokenHash}
    `;
    await transaction`
      insert into api_tokens (
        user_id, name, token_hash, token_prefix, token_kind, scopes,
        oauth_client_id, oauth_refresh_family_id, resource, expires_at
      )
      values (
        ${current.userId}, ${oauthAccessTokenName(String(rows[0].client_name))}, ${accessTokenHash},
        ${accessTokenPrefix}, 'oauth_access', ${scopes}, ${clientId}, ${current.familyId},
        ${current.resource}, ${accessExpiresAt}
      )
    `;
    await transaction`
      insert into oauth_refresh_tokens (
        token_hash, family_id, client_id, user_id, scopes, resource, expires_at
      )
      values (
        ${refreshTokenHash}, ${current.familyId}, ${clientId}, ${current.userId},
        ${scopes}, ${current.resource}, ${refreshExpiresAt}
      )
    `;
    return { ...current, scopes };
  });
}

export async function revokeOAuthRefreshTokenByHash(
  tokenHash: string,
  clientId: string,
): Promise<boolean> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      select *
      from oauth_refresh_tokens
      where token_hash = ${tokenHash}
        and client_id = ${clientId}
      for update
    `;
    if (!rows[0]) {
      return false;
    }
    await transaction`
      update oauth_refresh_tokens
      set revoked_at = coalesce(revoked_at, now())
      where family_id = ${rows[0].family_id}
    `;
    await transaction`
      update api_tokens
      set revoked_at = coalesce(revoked_at, now())
      where oauth_refresh_family_id = ${rows[0].family_id}
    `;
    return true;
  });
}

export async function listSavedJobFiltersForUser(userId: string): Promise<SavedJobFilterRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const rows = await executeQueryWithDeadline("personalization.saved-job-filters", (sql) => sql`
    select *
    from saved_job_filters
    where user_id = ${userId}
    order by updated_at desc
  `);
  return rows.map(mapSavedJobFilter);
}

export async function insertSavedJobFilter({
  userId,
  name,
  q,
  types,
  regions,
  tenureTracks,
  researchClassifications,
}: {
  userId: string;
  name: string;
  q: string;
  types: JobType[];
  regions: Region[];
  tenureTracks: TenureTrack[];
  researchClassifications: UniversityResearchFilter[];
}): Promise<SavedJobFilterRecord> {
  const sql = getSql();
  const rows = await sql`
    insert into saved_job_filters (
      user_id,
      name,
      query,
      job_types,
      regions,
      tenure_tracks,
      research_classifications
    )
    values (
      ${userId},
      ${name},
      ${q},
      ${types},
      ${regions},
      ${tenureTracks},
      ${researchClassifications}
    )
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
  return withFreshTransaction("tracker.create-application", async (transaction) => {
    const rows = await transaction`
      with inserted_application as (
        insert into applications (
          user_id,
          job_id,
          season_id,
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
          ${application.seasonId || null},
          ${application.externalTitle || ""},
          ${application.externalOrganization || ""},
          ${application.externalUrl || ""},
          ${application.status},
          ${application.priority},
          ${application.deadline || null},
          ${application.notes}
        )
        returning *
      )
      select inserted_application.*, seasons.slug as season_slug
      from inserted_application
      join seasons on seasons.id = inserted_application.season_id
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

export async function ensureApplicationForPublicJob(
  application: ApplicationDraft,
  options: { rejectExisting?: boolean } = {},
): Promise<ApplicationRecord> {
  const jobId = application.jobId;
  if (!jobId) {
    throw new Error("Public job is required");
  }

  const sql = getSql();
  return sql.begin(async (transaction) => {
    const existing = await getApplicationForPublicJobWith(transaction, application.userId, jobId);
    if (existing) {
      if (options.rejectExisting) {
        throw new Error("Application already tracked");
      }
      return existing;
    }

    const jobRows = await transaction`
      select id, deadline, season_id
      from jobs
      where id = ${jobId}
        and status = 'published'
      limit 1
      for share
    `;
    if (!jobRows[0]) {
      throw new Error("Public job not found");
    }
    if (!jobRows[0].season_id) {
      throw new Error("Public job has no season");
    }

    const rows = await transaction`
      with inserted_application as (
        insert into applications (
          user_id,
          job_id,
          season_id,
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
          ${jobRows[0].season_id},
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
      )
      select inserted_application.*, seasons.slug as season_slug
      from inserted_application
      join seasons on seasons.id = inserted_application.season_id
    `;

    if (!rows[0]) {
      const raced = await getApplicationForPublicJobWith(transaction, application.userId, jobId);
      if (raced) {
        if (options.rejectExisting) {
          throw new Error("Application already tracked");
        }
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

  return getApplicationForPublicJobWith(
    undefined,
    userId,
    jobId,
    "personalization.application-for-job",
  );
}

async function getApplicationForPublicJobWith(
  sql: SqlExecutor | undefined,
  userId: string,
  jobId: string,
  deadlineOperation?: string,
): Promise<ApplicationRecord | undefined> {
  const createQuery = (querySql: SqlExecutor) => querySql`
    select
      applications.*,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region,
      jobs.status as job_status,
      seasons.slug as season_slug
    from applications
    join jobs on jobs.id = applications.job_id
    join seasons on seasons.id = applications.season_id
    left join universities on universities.id = jobs.university_id
    where applications.user_id = ${userId}
      and applications.job_id = ${jobId}
    limit 1
  `;
  const rows = deadlineOperation
    ? await executeQueryWithDeadline(deadlineOperation, (freshSql) => createQuery(freshSql))
    : await createQuery(sql ?? getSql());
  return rows[0] ? mapApplicationWithJob(rows[0]) : undefined;
}

export async function listTrackedPublicApplicationsForUser(
  userId: string,
  jobIds?: readonly string[],
): Promise<Array<{ jobId: string; applicationId: string }>> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  if (jobIds?.length === 0) {
    return [];
  }

  const createQuery = (sql: SqlExecutor) => jobIds
    ? sql`
        select job_id, id
        from applications
        where user_id = ${userId}
          and job_id = any(${[...jobIds]}::uuid[])
      `
    : sql`
        select job_id, id
        from applications
        where user_id = ${userId}
          and job_id is not null
      `;
  const rows = await executeQueryWithDeadline(
    "personalization.tracked-applications",
    (sql) => createQuery(sql),
  );
  return rows.map((row) => ({
    jobId: String(row.job_id),
    applicationId: String(row.id),
  }));
}

export async function listPublicJobEditAccessForUser(
  userId: string,
  jobIds: readonly string[],
): Promise<JobEditAccess[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const uniqueJobIds = [...new Set(jobIds)];
  if (uniqueJobIds.length === 0) {
    return [];
  }

  const rows = await executeQueryWithDeadline("personalization.job-edit-access", (sql) => sql`
    with active_actor as materialized (
      select users.id, users.role
      from users
      where users.id = ${userId}
        and users.suspended_at is null
    )
    select
      jobs.id as job_id,
      case
        when actor.role in ('moderator', 'admin')
          or exists (
            select 1
            from season_moderators
            where season_moderators.user_id = actor.id
              and season_moderators.season_id = jobs.season_id
          )
          then 'moderation'
        else 'submission'
      end as edit_mode
    from jobs
    cross join active_actor as actor
    where jobs.id = any(${uniqueJobIds}::uuid[])
      and jobs.status = 'published'
      and (
        actor.role in ('moderator', 'admin')
        or jobs.submitted_by = actor.id
        or exists (
          select 1
          from season_moderators
          where season_moderators.user_id = actor.id
            and season_moderators.season_id = jobs.season_id
        )
      )
  `);
  return rows.flatMap((row): JobEditAccess[] => {
    const mode: unknown = row.edit_mode;
    return mode === "submission" || mode === "moderation"
      ? [{ jobId: String(row.job_id), mode }]
      : [];
  });
}

export async function listApplicationsForUser(
  userId: string,
  options: ApplicationListOptions = {},
): Promise<ApplicationRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const seasonSlug = options.seasonSlug?.trim() || null;
  const statuses = options.statuses ?? [];
  const notesPreviewLength = clampApplicationNotesPreviewLength(options.notesPreviewLength);
  const limit = clampPrivateListLimit(options.limit);
  const offset = clampPrivateListOffset(options.offset);
  const rows = await executeQueryWithDeadline("tracker.applications", (sql) => sql`
    select
      applications.id,
      applications.user_id,
      applications.job_id,
      applications.external_title,
      applications.external_organization,
      applications.external_url,
      applications.status,
      applications.priority,
      applications.deadline,
      case
        when ${notesPreviewLength}::integer is null then applications.notes
        else left(applications.notes, ${notesPreviewLength}::integer)
      end as notes,
      applications.created_at,
      applications.updated_at,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region,
      jobs.status as job_status,
      seasons.slug as season_slug
    from applications
    join seasons on seasons.id = applications.season_id
    left join jobs on jobs.id = applications.job_id
    left join universities on universities.id = jobs.university_id
    where applications.user_id = ${userId}
      and (${seasonSlug}::text is null or seasons.slug = ${seasonSlug})
      and (${statuses.length} = 0 or applications.status = any(${[...statuses]}::text[]))
    order by applications.created_at desc, applications.id desc
    limit ${limit}
    offset ${offset}
  `);
  return rows.map(mapApplicationWithJob);
}

export async function countApplicationsForUser(userId: string): Promise<number> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return 0;
  }

  const rows = await getSql()`
    select count(*)::integer as count
    from applications
    where user_id = ${userId}
  `;
  return Number(rows[0]?.count ?? 0);
}

export async function getApplicationForUser(
  applicationId: string,
  userId: string,
): Promise<ApplicationRecord | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const rows = await executeQueryWithDeadline("tracker.application", (sql) => sql`
    select
      applications.*,
      jobs.slug as job_slug,
      jobs.position_name as job_position_name,
      coalesce(universities.name, jobs.university) as job_university,
      coalesce(universities.region, jobs.region) as job_region,
      jobs.status as job_status,
      seasons.slug as season_slug
    from applications
    join seasons on seasons.id = applications.season_id
    left join jobs on jobs.id = applications.job_id
    left join universities on universities.id = jobs.university_id
    where applications.id = ${applicationId}
      and applications.user_id = ${userId}
    limit 1
  `);
  return rows[0] ? mapApplicationWithJob(rows[0]) : undefined;
}

export async function listApplicationEvents(
  applicationId: string,
  userId: string,
  options: ApplicationEventListOptions = {},
): Promise<ApplicationEventRecord[]> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return [];
  }

  const limit = clampPrivateListLimit(options.limit);
  const offset = clampPrivateListOffset(options.offset);
  const rows = await executeQueryWithDeadline("tracker.application-events", (sql) => sql`
    select application_events.*
    from application_events
    join applications on applications.id = application_events.application_id
    where application_events.application_id = ${applicationId}
      and applications.user_id = ${userId}
    order by application_events.occurred_at desc, application_events.id desc
    limit ${limit}
    offset ${offset}
  `);
  return rows.map(mapApplicationEvent);
}

export async function listOwnedApplicationEvents(
  applicationId: string,
  userId: string,
  options: ApplicationEventListOptions = {},
): Promise<ApplicationEventRecord[] | undefined> {
  if (!hasDatabaseUrl()) {
    shouldUseSampleData();
    return undefined;
  }

  const limit = clampPrivateListLimit(options.limit);
  const offset = clampPrivateListOffset(options.offset);
  const rows = await executeQueryWithDeadline("tracker.owned-application-events", (sql) => sql`
    select
      application_events.*,
      applications.id as owner_application_id
    from applications
    left join lateral (
      select application_events.*
      from application_events
      where application_events.application_id = applications.id
      order by application_events.occurred_at desc, application_events.id desc
      limit ${limit}
      offset ${offset}
    ) application_events on true
    where applications.id = ${applicationId}
      and applications.user_id = ${userId}
    order by application_events.occurred_at desc, application_events.id desc
  `);
  if (!rows[0]) {
    return undefined;
  }
  return rows.filter((row) => row.id).map(mapApplicationEvent);
}

export async function updateApplicationForUser({
  applicationId,
  userId,
  patch,
}: {
  applicationId: string;
  userId: string;
  patch: TrackerApplicationPatch;
}): Promise<ApplicationRecord | undefined> {
  return getSql().begin(async (transaction) => {
    const existingRows = await transaction`
      select applications.*, seasons.slug as season_slug
      from applications
      join seasons on seasons.id = applications.season_id
      where applications.id = ${applicationId}
        and applications.user_id = ${userId}
      for update of applications
    `;
    if (!existingRows[0]) {
      return undefined;
    }
    const existing = mapApplication(existingRows[0]);
    assertValidTrackerApplicationPatch(existing, patch);
    const nextStatus = patch.status ?? existing.status;
    const rows = await transaction`
      with updated_application as (
        update applications
        set
          external_title = case
            when ${patch.externalTitle !== undefined} then ${patch.externalTitle ?? ""}
            else external_title
          end,
          external_organization = case
            when ${patch.externalOrganization !== undefined} then ${patch.externalOrganization ?? ""}
            else external_organization
          end,
          external_url = case
            when ${patch.externalUrl !== undefined} then ${patch.externalUrl ?? ""}
            else external_url
          end,
          status = ${nextStatus},
          priority = case
            when ${patch.priority !== undefined} then ${patch.priority ?? existing.priority}
            else priority
          end,
          deadline = case
            when ${patch.deadline !== undefined} then ${patch.deadline || null}
            else deadline
          end,
          notes = case
            when ${patch.notes !== undefined} then ${patch.notes ?? ""}
            else notes
          end,
          updated_at = ${nextApplicationUpdatedAtSql(transaction)}
        where id = ${applicationId}
          and user_id = ${userId}
        returning *
      )
      select
        updated_application.*,
        jobs.slug as job_slug,
        jobs.position_name as job_position_name,
        coalesce(universities.name, jobs.university) as job_university,
        coalesce(universities.region, jobs.region) as job_region,
        jobs.status as job_status,
        seasons.slug as season_slug
      from updated_application
      join seasons on seasons.id = updated_application.season_id
      left join jobs on jobs.id = updated_application.job_id
      left join universities on universities.id = jobs.university_id
    `;
    if (nextStatus !== existing.status) {
      await addApplicationEventWith(
        transaction,
        applicationId,
        userId,
        "status_changed",
        buildStatusChangeBody(existing.status, nextStatus, ""),
      );
    }
    await addAuditLogWith(transaction, userId, "application.updated", "application", applicationId, {
      fields: Object.keys(patch),
      ...(nextStatus !== existing.status ? { from: existing.status, to: nextStatus } : {}),
    });
    return mapApplicationWithJob(rows[0]);
  });
}

export async function deleteApplicationForUser(
  applicationId: string,
  userId: string,
): Promise<ApplicationRecord | undefined> {
  return getSql().begin(async (transaction) => {
    const rows = await transaction`
      with deleted_application as (
        delete from applications
        where id = ${applicationId}
          and user_id = ${userId}
        returning *
      )
      select deleted_application.*, seasons.slug as season_slug
      from deleted_application
      join seasons on seasons.id = deleted_application.season_id
    `;
    if (!rows[0]) {
      return undefined;
    }
    await addAuditLogWith(transaction, userId, "application.deleted", "application", applicationId, {
      jobId: rows[0].job_id ? String(rows[0].job_id) : null,
      title: String(rows[0].external_title ?? ""),
    });
    return mapApplication(rows[0]);
  });
}

export async function insertApplicationEventForUser({
  applicationId,
  userId,
  event,
}: {
  applicationId: string;
  userId: string;
  event: TrackerEventInput;
}): Promise<ApplicationEventRecord | undefined> {
  return getSql().begin(async (transaction) => {
    const applications = await transaction`
      select id
      from applications
      where id = ${applicationId}
        and user_id = ${userId}
      for update
    `;
    if (!applications[0]) {
      return undefined;
    }
    const rows = await transaction`
      insert into application_events (
        application_id, user_id, event_type, body, occurred_at
      )
      values (
        ${applicationId}, ${userId}, ${event.eventType}, ${event.body},
        ${event.occurredAt ? new Date(event.occurredAt) : new Date()}
      )
      returning *
    `;
    await addAuditLogWith(transaction, userId, "application.event_added", "application", applicationId, {
      eventId: String(rows[0].id),
      eventType: event.eventType,
    });
    return mapApplicationEvent(rows[0]);
  });
}

export async function updateApplicationStatus({
  applicationId,
  userId,
  requestedStatus,
  expectedUpdatedAt,
  note,
}: {
  applicationId: string;
  userId: string;
  requestedStatus?: ApplicationStatus;
  expectedUpdatedAt: string;
  note: string;
}): Promise<void> {
  await changeApplicationStatus({
    applicationId,
    userId,
    requestedStatus,
    expectedUpdatedAt,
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
  expectedUpdatedAt,
  note,
  auditAction,
}: {
  applicationId: string;
  userId: string;
  requestedStatus?: ApplicationStatus;
  expectedUpdatedAt?: string;
  note: string;
  auditAction: string;
}): Promise<void> {
  const sql = getSql();
  await sql.begin(async (transaction) => {
    const applicationRows = await transaction`
      select applications.*, seasons.slug as season_slug
      from applications
      join seasons on seasons.id = applications.season_id
      where applications.id = ${applicationId}
        and applications.user_id = ${userId}
      for update of applications
    `;
    if (!applicationRows[0]) {
      throw new Error("Application not found");
    }

    const application = mapApplication(applicationRows[0]);
    // A note does not express a status change. Resolve its status from the
    // locked row so an unchanged dropdown in an old tab cannot undo a move.
    // Explicit corrections, in contrast, must use the version the form showed.
    if (
      requestedStatus !== undefined &&
      expectedUpdatedAt !== undefined &&
      application.updatedAt !== expectedUpdatedAt
    ) {
      throw new Error("Application changed before this update completed");
    }
    const status = requestedStatus === undefined
      ? application.status
      : correctApplicationStatus(application.status, requestedStatus);
    if (status === application.status && !note.trim()) {
      return;
    }

    const updatedRows = await transaction`
      update applications
      set
        status = ${status},
        notes = coalesce(nullif(${note}, ''), notes),
        updated_at = ${nextApplicationUpdatedAtSql(transaction)}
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
      status === application.status ? "note" : "status_changed",
      status === application.status
        ? note
        : buildStatusChangeBody(application.status, status, note),
    );
    await addAuditLogWith(
      transaction,
      userId,
      status === application.status ? "application.note_added" : auditAction,
      "application",
      applicationId,
      status === application.status ? {} : { from: application.status, to: status },
    );
  });
}

function nextApplicationUpdatedAtSql(sql: SqlExecutor) {
  // updatedAt crosses the JS/JSON boundary at millisecond precision. Every
  // serialized application edit must advance that visible version, even if
  // two writes share a transaction timestamp or the clock moves backwards.
  return sql`greatest(now(), applications.updated_at + interval '1 millisecond')`;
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
    values (${actorId}, ${action}, ${entityType}, ${entityId}, ${JSON.stringify(metadata)}::text::jsonb)
  `;
}

async function supersedePendingJobEditSuggestionsWith(
  sql: SqlExecutor,
  actorId: string | null,
  jobId: string,
  reason: string,
): Promise<void> {
  await sql`
    with superseded as (
      update job_edit_suggestions
      set
        status = 'superseded',
        resolved_at = statement_timestamp(),
        updated_at = statement_timestamp()
      where job_id = ${jobId}
        and status = 'pending'
      returning id
    )
    insert into audit_log (
      actor_id,
      action,
      entity_type,
      entity_id,
      metadata
    )
    select
      ${actorId},
      'job.suggestion_superseded',
      'job_edit_suggestion',
      superseded.id,
      jsonb_build_object(
        'jobId',
        ${jobId}::text,
        'reason',
        ${reason}::text
      )
    from superseded
  `;
}

async function listJobIdentitiesForSeasonFromDb(
  sql: SqlExecutor,
  seasonId: string | null,
): Promise<JobIdentity[]> {
  const rows = await sql`
    select
      jobs.id,
      jobs.season_id,
      jobs.position_name,
      coalesce(universities.name, jobs.university) as university,
      jobs.school_department,
      jobs.url
    from jobs
    left join universities on universities.id = jobs.university_id
    where jobs.status in ('pending', 'published')
      and jobs.season_id is not distinct from ${seasonId}
  `;
  return rows.map((row) => ({
    id: String(row.id),
    seasonId: row.season_id ? String(row.season_id) : null,
    positionName: String(row.position_name),
    university: String(row.university),
    schoolDepartment: String(row.school_department ?? ""),
    url: String(row.url),
  }));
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
    role: row.role as UserRecord["role"],
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapAdminUserSummary(row: Record<string, unknown>): AdminUserSummary {
  return {
    ...mapUser(row),
    suspendedAt: row.suspended_at ? asIso(row.suspended_at) : null,
    hasPasskey: Boolean(row.has_passkey),
    passwordUsername: row.password_username ? String(row.password_username) : null,
  };
}

function mapModeratorSeasonGrant(row: Record<string, unknown>): ModeratorSeasonGrant {
  const seasonSlug = String(row.season_slug);
  return {
    seasonId: String(row.season_id),
    seasonSlug,
    seasonName: formatSeasonName(seasonSlug),
  };
}

function mapPasskeyCredential(row: Record<string, unknown>): PasskeyCredentialRecord {
  return {
    id: String(row.credential_id),
    userId: String(row.user_id),
    name: String(row.display_name),
    publicKey: new Uint8Array(row.public_key as Uint8Array),
    counter: Number(row.counter),
    transports: (row.transports ?? []) as PasskeyCredentialRecord["transports"],
    deviceType: row.device_type as PasskeyCredentialRecord["deviceType"],
    backedUp: Boolean(row.backed_up),
    lastUsedAt: row.last_used_at ? asIso(row.last_used_at) : null,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapPasskeyCredentialSummary(row: Record<string, unknown>): PasskeyCredentialSummary {
  return {
    id: String(row.credential_id),
    name: String(row.display_name),
    deviceType: row.device_type as PasskeyCredentialSummary["deviceType"],
    backedUp: Boolean(row.backed_up),
    lastUsedAt: row.last_used_at ? asIso(row.last_used_at) : null,
    createdAt: asIso(row.created_at),
  };
}

function mapPasskeyCredentialWithUser(
  row: Record<string, unknown>,
): PasskeyCredentialWithUser {
  return {
    ...mapPasskeyCredential(row),
    authGeneration: Number(row.auth_generation),
    user: mapUser({
      id: row.user_id,
      name: row.user_name,
      role: row.user_role,
      created_at: row.user_created_at,
      updated_at: row.user_updated_at,
    }),
  };
}

function mapPasswordCredentialWithUser(
  row: Record<string, unknown>,
): PasswordCredentialWithUser {
  return {
    userId: String(row.user_id),
    authGeneration: Number(row.auth_generation),
    username: String(row.username),
    passwordHash: String(row.password_hash),
    createdAt: asIso(row.credential_created_at),
    updatedAt: asIso(row.credential_updated_at),
    user: mapUser({
      id: row.user_id,
      name: row.user_name,
      role: row.user_role,
      created_at: row.user_created_at,
      updated_at: row.user_updated_at,
    }),
  };
}

function mapWebAuthnChallenge(row: Record<string, unknown>): WebAuthnChallengeRecord {
  return {
    tokenHash: String(row.token_hash),
    challenge: String(row.challenge),
    ceremony: row.ceremony as WebAuthnCeremony,
    pendingUserId: row.pending_user_id ? String(row.pending_user_id) : null,
    pendingName: row.pending_name ? String(row.pending_name) : null,
    pendingAuthGeneration:
      row.pending_auth_generation === null || row.pending_auth_generation === undefined
        ? null
        : Number(row.pending_auth_generation),
    returnTo: String(row.return_to),
    expiresAt: asIso(row.credential_expires_at ?? row.expires_at),
    createdAt: asIso(row.credential_created_at ?? row.created_at),
  };
}

function mapSeason(row: Record<string, unknown>, maintainers: SeasonMaintainerRecord[]): SeasonRecord {
  const slug = String(row.slug);
  return {
    id: String(row.id),
    slug,
    name: formatSeasonName(slug),
    startsOn: asDate(row.starts_on),
    endsOn: asDate(row.ends_on),
    description: String(row.description ?? ""),
    archiveNote: String(row.archive_note ?? ""),
    maintainers,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapSeasonMaintainers(value: unknown): SeasonMaintainerRecord[] {
  if (!Array.isArray(value)) {
    throw new Error("Season maintainers must be returned as an array");
  }
  return value.map((row) => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      throw new Error("Season maintainer rows must be objects");
    }
    return mapSeasonMaintainer(row as Record<string, unknown>);
  });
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

function mapUniversityDirectoryRecord(
  row: Record<string, unknown>,
): UniversityDirectoryRecord {
  return {
    slug: String(row.slug),
    name: String(row.name),
    region: row.region as Region,
    researchClassification: mapUniversityClassification(row, "research"),
    institutionalClassification: mapUniversityClassification(row, "institutional"),
    publishedSeasonCount: Number(row.published_season_count ?? 0),
    publishedJobCount: Number(row.published_job_count ?? 0),
    updatedAt: asIso(row.profile_updated_at ?? row.updated_at),
  };
}

function mapUniversityProfileRecord(
  row: Record<string, unknown>,
): UniversityProfileRecord {
  return {
    ...mapUniversityDirectoryRecord(row),
    website: String(row.website ?? ""),
  };
}

function mapUniversityClassification(
  row: Record<string, unknown>,
  prefix: "research" | "institutional",
): UniversityClassificationRecord | null {
  const scheme = row[`${prefix}_scheme`];
  if (scheme !== "carnegie_research" && scheme !== "carnegie_institutional") {
    return null;
  }
  return {
    scheme,
    editionYear: Number(row[`${prefix}_edition_year`]),
    code: String(row[`${prefix}_code`]),
    label: String(row[`${prefix}_label`]),
    sourceName: classificationSourceName(row[`${prefix}_source_name`]),
    sourceUrl: String(row[`${prefix}_source_url`] ?? ""),
    publishedOn: String(row[`${prefix}_published_on`] ?? ""),
    retrievedOn: String(row[`${prefix}_retrieved_on`] ?? ""),
    license: String(row[`${prefix}_license`] ?? ""),
  };
}

function classificationSourceName(value: unknown): string {
  return value === "carnegie_classifications"
    ? "Carnegie Classifications"
    : String(value ?? "");
}

function listSampleUniversitiesPage(
  filters: UniversityDirectoryFilters,
): UniversityDirectoryPage {
  const normalizedQuery = normalizeUniversitySearchText(filters.q);
  const matching = sampleUniversities
    .filter((university) => sampleJobs.some((job) => (
      job.status === "published" && job.universityId === university.id
    )))
    .map((university) => getSampleUniversityProfileBySlug(university.slug))
    .filter((university): university is UniversityProfileRecord => Boolean(university))
    .filter((university) => {
      if (!normalizedQuery) return true;
      const aliases = sampleUniversityAliases
        .filter((alias) => alias.universityId === sampleUniversityIdBySlug(university.slug))
        .map((alias) => alias.alias);
      return [
        university.name,
        university.region,
        ...aliases,
      ].some((value) => normalizeUniversitySearchText(value).includes(normalizedQuery));
    })
    .filter((university) => universityMatchesResearchFilter(
      university.researchClassification,
      filters.research,
    ))
    .map(toUniversityDirectoryRecord)
    .sort((a, b) => (
      a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug)
    ));
  const offset = (filters.page - 1) * publicUniversitiesPageSize;
  return {
    universities: matching.slice(offset, offset + publicUniversitiesPageSize),
    totalCount: matching.length,
  };
}

function getSampleUniversityProfileBySlug(
  slug: string,
): UniversityProfileRecord | undefined {
  const university = sampleUniversities.find((candidate) => candidate.slug === slug);
  if (!university) return undefined;
  const jobs = sampleJobs.filter((job) => (
    job.status === "published" && job.universityId === university.id
  ));
  if (jobs.length === 0) return undefined;

  const researchClassification = getSampleUniversityClassification(
    university.id,
    "carnegie_research",
  );
  const institutionalClassification = getSampleUniversityClassification(
    university.id,
    "carnegie_institutional",
  );
  const classificationUpdates = sampleUniversityClassifications
    .filter((classification) => classification.universityId === university.id)
    .map((classification) => classification.updatedAt);
  return {
    slug: university.slug,
    name: university.name,
    website: university.website,
    region: university.region,
    researchClassification,
    institutionalClassification,
    publishedSeasonCount: new Set(jobs.map((job) => job.seasonId).filter(Boolean)).size,
    publishedJobCount: jobs.length,
    updatedAt: latestIsoTimestamp([
      university.updatedAt,
      ...jobs.map((job) => job.updatedAt),
      ...classificationUpdates,
    ]),
  };
}

function toUniversityDirectoryRecord(
  university: UniversityProfileRecord,
): UniversityDirectoryRecord {
  return {
    slug: university.slug,
    name: university.name,
    region: university.region,
    researchClassification: university.researchClassification,
    institutionalClassification: university.institutionalClassification,
    publishedSeasonCount: university.publishedSeasonCount,
    publishedJobCount: university.publishedJobCount,
    updatedAt: university.updatedAt,
  };
}

function getSampleUniversityClassification(
  universityId: string,
  scheme: UniversityClassificationRecord["scheme"],
): UniversityClassificationRecord | null {
  const classification = sampleUniversityClassifications
    .filter((candidate) => (
      candidate.universityId === universityId && candidate.scheme === scheme
    ))
    .sort((a, b) => (
      b.editionYear - a.editionYear
      || b.updatedAt.localeCompare(a.updatedAt)
      || a.code.localeCompare(b.code)
    ))[0];
  if (!classification) return null;
  return {
    scheme: classification.scheme,
    editionYear: classification.editionYear,
    code: classification.code,
    label: classification.label,
    sourceName: classification.sourceName,
    sourceUrl: classification.sourceUrl,
    publishedOn: classification.publishedOn,
    retrievedOn: classification.retrievedOn,
    license: classification.license,
  };
}

function listSampleUniversityJobsPage(
  slug: string,
  page: number,
): UniversityJobsPage | undefined {
  const university = sampleUniversities.find((candidate) => candidate.slug === slug);
  if (!university) return undefined;
  const jobs = sampleJobs
    .filter((job) => (
      job.status === "published" && job.universityId === university.id
    ))
    .sort((a, b) => (
      b.seasonSlug.localeCompare(a.seasonSlug)
      || b.postedOn.localeCompare(a.postedOn)
      || b.createdAt.localeCompare(a.createdAt)
      || b.id.localeCompare(a.id)
    ));
  if (jobs.length === 0) return undefined;
  const offset = (page - 1) * publicUniversityJobsPageSize;
  return {
    jobs: jobs
      .slice(offset, offset + publicUniversityJobsPageSize)
      .map(toPublicJobRecord),
    totalCount: jobs.length,
  };
}

function universityMatchesResearchFilter(
  classification: UniversityClassificationRecord | null,
  filter: UniversityResearchFilter | null,
): boolean {
  if (!filter) return true;
  if (filter === "unavailable") return classification === null;
  return classification?.code === universityResearchFilterCode(filter);
}

function jobResearchClassificationValues(
  filters: readonly UniversityResearchFilter[],
): string[] {
  return [...new Set(filters.flatMap((filter) => {
    if (filter === "unavailable") return [filter];
    const code = universityResearchFilterCode(filter);
    return code ? [code] : [];
  }))];
}

function publicJobResearchFilterSql(
  sql: SqlExecutor,
  researchClassifications: readonly string[],
) {
  if (researchClassifications.length === 0) {
    return { join: sql``, predicate: sql`` };
  }
  return {
    join: sql`
      left join lateral (
        select university_classifications.classification_code
        from university_classifications
        where university_classifications.university_id = universities.id
          and university_classifications.classification_scheme = 'carnegie_research'
        order by
          university_classifications.edition_year desc,
          university_classifications.updated_at desc,
          university_classifications.id
        limit 1
      ) as latest_research_classification on true
    `,
    predicate: sql`
      and coalesce(
        latest_research_classification.classification_code,
        'unavailable'
      ) = any(${researchClassifications}::text[])
    `,
  };
}

const samplePublicJobFilterContext: PublicJobFilterContext = {
  researchClassificationCode(job) {
    if (!job.universityId) return null;
    return getSampleUniversityClassification(
      job.universityId,
      "carnegie_research",
    )?.code ?? null;
  },
};

function sampleUniversityIdBySlug(slug: string): string | undefined {
  return sampleUniversities.find((university) => university.slug === slug)?.id;
}

function latestIsoTimestamp(values: readonly string[]): string {
  return values.reduce((latest, value) => value > latest ? value : latest, "");
}

function mapPublicJob(row: Record<string, unknown>): PublicJobRecord {
  const seasonSlug = String(row.season_slug ?? "");
  return {
    id: String(row.id),
    slug: String(row.slug),
    positionName: String(row.position_name),
    university: String(row.university_name ?? row.university),
    universityId: row.university_id ? String(row.university_id) : null,
    schoolDepartment: String(row.school_department ?? ""),
    url: String(row.url),
    applicationUrl: String(row.application_url ?? ""),
    type: (row.job_types ?? []) as PublicJobRecord["type"],
    tenureTrack: row.tenure_track as PublicJobRecord["tenureTrack"],
    deadline: asDate(row.deadline),
    deadlineIsPriority: Boolean(row.deadline_is_priority ?? false),
    postedOn: asDate(row.posted_on),
    region: (row.university_region ?? row.region) as PublicJobRecord["region"],
    seasonSlug,
    seasonName: seasonSlug ? formatSeasonName(seasonSlug) : "Unassigned season",
    ...(row.submitter_name ? { submitterName: String(row.submitter_name) } : {}),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapPublicJobDetail(row: Record<string, unknown>): PublicJobDetailRecord {
  return {
    ...mapPublicJob(row),
    editHistory: mapPublicJobEditHistory(row.edit_history),
  };
}

function mapPublicJobEditHistory(value: unknown): PublicJobEditRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((candidate): PublicJobEditRecord[] => {
    if (!isRecord(candidate)) {
      return [];
    }
    const kind = candidate.kind;
    if (
      (kind !== "published" && kind !== "updated")
      || (typeof candidate.editedAt !== "string" && !(candidate.editedAt instanceof Date))
    ) {
      return [];
    }
    const changes = Array.isArray(candidate.changes)
      ? candidate.changes.flatMap(mapPublicJobEditChange)
      : [];
    if (kind === "updated" && changes.length === 0) {
      return [];
    }
    return [{
      kind,
      editedAt: asIso(candidate.editedAt),
      changes,
    }];
  });
}

function mapPublicJobEditChange(value: unknown): PublicJobEditChange[] {
  if (
    !isRecord(value)
    || !isPublicJobEditField(value.field)
    || !isPublicJobEditValue(value.previousValue)
    || !isPublicJobEditValue(value.newValue)
  ) {
    return [];
  }
  return [{
    field: value.field,
    previousValue: clonePublicJobEditValue(value.previousValue),
    newValue: clonePublicJobEditValue(value.newValue),
  }];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPublicJobEditField(value: unknown): value is PublicJobEditField {
  return typeof value === "string"
    && (publicJobEditFields as readonly string[]).includes(value);
}

function isPublicJobEditValue(value: unknown): value is PublicJobEditValue {
  return value === null
    || typeof value === "string"
    || typeof value === "boolean"
    || (Array.isArray(value) && value.every((item) => typeof item === "string"));
}

function clonePublicJobEditValue(value: PublicJobEditValue): PublicJobEditValue {
  return Array.isArray(value) ? [...value] : value;
}

function mapJob(row: Record<string, unknown>): JobRecord {
  const seasonSlug = String(row.season_slug ?? "");
  return {
    id: String(row.id),
    slug: String(row.slug),
    positionName: String(row.position_name),
    university: String(row.university_name ?? row.university),
    universityId: row.university_id ? String(row.university_id) : null,
    schoolDepartment: String(row.school_department ?? ""),
    url: String(row.url),
    applicationUrl: String(row.application_url ?? ""),
    canonicalUrl: String(row.canonical_url),
    type: (row.job_types ?? []) as JobRecord["type"],
    tenureTrack: row.tenure_track as JobRecord["tenureTrack"],
    deadline: asDate(row.deadline),
    deadlineIsPriority: Boolean(row.deadline_is_priority ?? false),
    postedOn: asDate(row.posted_on),
    region: (row.university_region ?? row.region) as JobRecord["region"],
    status: row.status as JobRecord["status"],
    source: String(row.source ?? "user_submission"),
    seasonId: row.season_id ? String(row.season_id) : null,
    seasonSlug,
    seasonName: seasonSlug ? formatSeasonName(seasonSlug) : "Unassigned season",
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
  const seasonSlug = String(row.season_slug ?? "");
  return {
    id: String(row.id),
    userId: String(row.user_id),
    jobId: row.job_id ? String(row.job_id) : null,
    seasonSlug,
    seasonName: formatSeasonName(seasonSlug),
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
        status: row.job_status as JobRecord["status"],
      }
    : null;
  return application;
}

function assertValidTrackerApplicationPatch(
  existing: ApplicationRecord,
  patch: TrackerApplicationPatch,
): void {
  if (
    existing.jobId &&
    (patch.externalTitle !== undefined ||
      patch.externalOrganization !== undefined ||
      patch.externalUrl !== undefined)
  ) {
    throw new Error(
      "Public-job title, organization, and URL are managed by the public job record.",
    );
  }
  if (!existing.jobId && patch.externalTitle !== undefined && !patch.externalTitle.trim()) {
    throw new Error("External opportunity title cannot be empty.");
  }
}

function mapApplicationEvent(row: Record<string, unknown>): ApplicationEventRecord {
  return {
    id: String(row.id),
    applicationId: String(row.application_id),
    userId: String(row.user_id),
    eventType: String(row.event_type),
    body: String(row.body ?? ""),
    occurredAt: asIso(row.occurred_at),
  };
}

function mapSavedJobFilter(row: Record<string, unknown>): SavedJobFilterRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    q: String(row.query ?? ""),
    types: (row.job_types ?? []) as JobType[],
    regions: (row.regions ?? []) as Region[],
    tenureTracks: (row.tenure_tracks ?? []) as TenureTrack[],
    researchClassifications: (row.research_classifications ?? []) as UniversityResearchFilter[],
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapApiToken(row: Record<string, unknown>): ApiTokenRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.name),
    tokenPrefix: String(row.token_prefix),
    tokenKind: row.token_kind as ApiTokenKind,
    scopes: (row.scopes ?? []) as ApiScope[],
    oauthClientId: row.oauth_client_id ? String(row.oauth_client_id) : null,
    resource: row.resource ? String(row.resource) : null,
    expiresAt: asIso(row.expires_at),
    lastUsedAt: row.last_used_at ? asIso(row.last_used_at) : null,
    revokedAt: row.revoked_at ? asIso(row.revoked_at) : null,
    createdAt: asIso(row.created_at),
  };
}

function mapApiTokenWithUser(row: Record<string, unknown>): ApiTokenWithUser {
  return {
    ...mapApiToken(row),
    user: mapUser({
      id: row.user_id,
      name: row.user_name,
      role: row.user_role,
      created_at: row.user_created_at,
      updated_at: row.user_updated_at,
    }),
  };
}

function mapOAuthClient(row: Record<string, unknown>): OAuthClientRecord {
  return {
    clientId: String(row.client_id),
    clientName: String(row.client_name),
    redirectUris: (row.redirect_uris ?? []) as string[],
    grantTypes: (row.grant_types ?? []) as OAuthClientRecord["grantTypes"],
    tokenEndpointAuthMethod: "none",
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapOAuthAuthorizationCode(row: Record<string, unknown>): OAuthAuthorizationCodeRecord {
  return {
    codeHash: String(row.code_hash),
    clientId: String(row.client_id),
    userId: String(row.user_id),
    redirectUri: String(row.redirect_uri),
    codeChallenge: String(row.code_challenge),
    scopes: (row.scopes ?? []) as ApiScope[],
    resource: String(row.resource),
    expiresAt: asIso(row.expires_at),
    createdAt: asIso(row.created_at),
  };
}

function mapOAuthRefreshToken(row: Record<string, unknown>): OAuthRefreshTokenRecord {
  return {
    tokenHash: String(row.token_hash),
    familyId: String(row.family_id),
    clientId: String(row.client_id),
    userId: String(row.user_id),
    scopes: (row.scopes ?? []) as ApiScope[],
    resource: String(row.resource),
    expiresAt: asIso(row.expires_at),
    revokedAt: row.revoked_at ? asIso(row.revoked_at) : null,
    replacedByHash: row.replaced_by_hash ? String(row.replaced_by_hash) : null,
    createdAt: asIso(row.created_at),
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

function clampPublicJobOffset(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(10000, Math.max(0, Math.trunc(value ?? 0)));
}

function normalizeCollectionPage(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    return 1;
  }
  return Math.min(value, maximumUniversityPage);
}

function clampPrivateListLimit(value: number | undefined): number | null {
  if (value === undefined) {
    return null;
  }
  if (!Number.isFinite(value)) {
    return 100;
  }
  return Math.min(500, Math.max(1, Math.trunc(value)));
}

function clampPrivateListOffset(value: number | undefined): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(10000, Math.max(0, Math.trunc(value ?? 0)));
}

function clampApplicationNotesPreviewLength(value: number | undefined): number | null {
  if (value === undefined) {
    return null;
  }
  if (!Number.isFinite(value)) {
    return maximumApplicationNotesLength;
  }
  return Math.min(maximumApplicationNotesLength, Math.max(0, Math.trunc(value)));
}

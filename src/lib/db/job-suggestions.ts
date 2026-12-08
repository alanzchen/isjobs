import type postgres from "postgres";

import type { ApiPrincipal } from "@/lib/api-auth";
import { executeQueryWithDeadline, withFreshTransaction } from "@/lib/db/client";
import { updateJobByActorInTransaction } from "@/lib/db/queries";
import type {
  JobEditSuggestionRecord,
  JobEditSuggestionReviewResult,
  PublicUser,
} from "@/lib/db/types";
import {
  jobEditPatchSchema,
  jobSuggestionChangesSchema,
  type JobEditPatch,
} from "@/lib/domain";
import {
  classifySuggestionField,
  expandSuggestionFieldSelection,
  getPublicJobEditValues,
  jobSuggestionFields,
  publicJobEditValuesEqual,
  suggestionDependencyGroup,
  type JobEditSuggestionReviewInput,
  type JobSuggestionChanges,
  type JobSuggestionEvidence,
  type JobSuggestionField,
  type PublicJobEditValue,
  type PublicJobEditValueSource,
} from "@/lib/job-suggestions";

const maximumPendingSuggestionsPerJobAndToken = 3;
const maximumPendingSuggestionsPerToken = 50;
const maximumDailySuggestionsPerToken = 200;
const maximumPendingSuggestionsPerJob = 25;
const maximumSuggestionQueuePageSize = 100;
const maximumSuggestionQueueOffset = 10_000;

export type InsertJobEditSuggestionInput = {
  principal: ApiPrincipal;
  jobId: string;
  jobSlug: string;
  proposedChanges: JobSuggestionChanges;
  baseValues: JobSuggestionChanges;
  derivedFields: JobSuggestionField[];
  rationale: string;
  evidence: JobSuggestionEvidence[];
  confidence?: number;
  externalId?: string;
  baseJobUpdatedAt: string;
  baseUniversityId: string | null;
  baseSeasonId: string | null;
  proposedUniversityId: string | null;
  proposedSeasonId: string | null;
  contentHash: string;
  requestHash: string;
};

export type PendingJobEditSuggestionReviewSource = {
  suggestion: JobEditSuggestionRecord;
  currentValues: JobSuggestionChanges;
  currentUniversityId: string | null;
  currentSeasonId: string | null;
  destinationAuthorized: boolean;
  universityTargetValid: boolean;
  seasonTargetValid: boolean;
};

export type PublishedJobSuggestionSubmissionSource = {
  id: string;
  slug: string;
  updatedAt: string;
  universityId: string | null;
  seasonId: string | null;
  currentValues: JobSuggestionChanges;
};

export class JobSuggestionDatabaseError extends Error {
  constructor(
    readonly code:
      | "credential_inactive"
      | "destination_forbidden"
      | "duplicate_job"
      | "duplicate_suggestion"
      | "forbidden"
      | "idempotency_conflict"
      | "not_found"
      | "rate_limited"
      | "suggestion_already_resolved"
      | "suggestion_conflict"
      | "suggestion_unavailable"
      | "validation_error",
    message: string,
  ) {
    super(message);
    this.name = "JobSuggestionDatabaseError";
  }
}

export async function getPublishedJobSuggestionSubmissionSource(
  slug: string,
): Promise<PublishedJobSuggestionSubmissionSource | undefined> {
  return executeQueryWithDeadline(
    "job-suggestions.submission-source",
    async (sql) => {
      const rows = await sql`
        select
          jobs.id,
          jobs.slug,
          jobs.updated_at,
          jobs.university_id,
          jobs.season_id,
          jobs.position_name as current_position_name,
          coalesce(universities.name, jobs.university) as current_university,
          jobs.school_department as current_school_department,
          jobs.url as current_url,
          jobs.application_url as current_application_url,
          jobs.job_types as current_job_types,
          jobs.tenure_track as current_tenure_track,
          jobs.deadline as current_deadline,
          jobs.deadline_is_priority as current_deadline_is_priority,
          jobs.posted_on as current_posted_on,
          coalesce(universities.region, jobs.region) as current_region,
          seasons.slug as current_season_slug
        from jobs
        left join seasons on seasons.id = jobs.season_id
        left join universities on universities.id = jobs.university_id
        where jobs.slug = ${slug}
          and jobs.status = 'published'
        limit 1
      `;
      const row = rows[0];
      if (!row) return undefined;
      return {
        id: String(row.id),
        slug: String(row.slug),
        updatedAt: asIso(row.updated_at),
        universityId: row.university_id
          ? String(row.university_id)
          : null,
        seasonId: row.season_id ? String(row.season_id) : null,
        currentValues: mapCurrentPublicValues(row),
      };
    },
  );
}

export async function findJobEditSuggestionByExternalId(
  principal: ApiPrincipal,
  externalId: string,
): Promise<JobEditSuggestionRecord | undefined> {
  return executeQueryWithDeadline(
    "job-suggestions.idempotency",
    async (sql) => {
      const rows = await sql`
        select
          job_edit_suggestions.*,
          jobs.slug as job_slug,
          reviewers.name as reviewer_name
        from job_edit_suggestions
        join jobs on jobs.id = job_edit_suggestions.job_id
        join api_tokens
          on api_tokens.id = job_edit_suggestions.submitted_by_token_id
        join users on users.id = api_tokens.user_id
        left join users as reviewers
          on reviewers.id = job_edit_suggestions.reviewed_by
        where job_edit_suggestions.submitted_by_token_id = ${principal.tokenId}
          and job_edit_suggestions.external_id = ${externalId}
          and api_tokens.user_id = ${principal.user.id}
          and api_tokens.revoked_at is null
          and api_tokens.expires_at > statement_timestamp()
          and users.suspended_at is null
        limit 1
      `;
      return rows[0] ? mapJobEditSuggestion(rows[0]) : undefined;
    },
  );
}

export async function insertJobEditSuggestion(
  input: InsertJobEditSuggestionInput,
): Promise<JobEditSuggestionRecord> {
  return withFreshTransaction("job-suggestions.submit", async (transaction) => {
    const sourceRows = await transaction`
      select
        api_tokens.id,
        api_tokens.user_id,
        api_tokens.name,
        api_tokens.token_kind,
        api_tokens.oauth_client_id,
        oauth_clients.client_name
      from api_tokens
      join users on users.id = api_tokens.user_id
      left join oauth_clients
        on oauth_clients.client_id = api_tokens.oauth_client_id
      where api_tokens.id = ${input.principal.tokenId}
        and api_tokens.user_id = ${input.principal.user.id}
        and api_tokens.revoked_at is null
        and api_tokens.expires_at > statement_timestamp()
        and users.suspended_at is null
      for update of api_tokens, users
    `;
    const source = sourceRows[0];
    if (!source) {
      throw new JobSuggestionDatabaseError(
        "credential_inactive",
        "The authenticated credential is no longer active.",
      );
    }

    if (input.externalId) {
      const existingRows = await transaction`
        select
          job_edit_suggestions.*,
          jobs.slug as job_slug,
          reviewers.name as reviewer_name
        from job_edit_suggestions
        join jobs on jobs.id = job_edit_suggestions.job_id
        left join users as reviewers
          on reviewers.id = job_edit_suggestions.reviewed_by
        where job_edit_suggestions.submitted_by_token_id = ${input.principal.tokenId}
          and job_edit_suggestions.external_id = ${input.externalId}
        limit 1
      `;
      if (existingRows[0]) {
        const existing = mapJobEditSuggestion(existingRows[0]);
        if (existing.requestHash !== input.requestHash) {
          throw new JobSuggestionDatabaseError(
            "idempotency_conflict",
            "This external ID was already used for a different suggestion.",
          );
        }
        return existing;
      }
    }

    const duplicateRows = await transaction`
      select id
      from job_edit_suggestions
      where submitted_by_token_id = ${input.principal.tokenId}
        and job_id = ${input.jobId}
        and content_hash = ${input.contentHash}
        and status = 'pending'
      limit 1
    `;
    if (duplicateRows[0]) {
      throw new JobSuggestionDatabaseError(
        "duplicate_suggestion",
        "An identical suggestion is already pending for this job.",
      );
    }

    const quotaRows = await transaction`
      select
        count(*) filter (
          where status = 'pending' and job_id = ${input.jobId}
        )::integer as pending_for_job,
        count(*) filter (
          where status = 'pending'
        )::integer as pending_total,
        count(*) filter (
          where submitted_at >= statement_timestamp() - interval '24 hours'
        )::integer as submitted_last_day
      from job_edit_suggestions
      where submitted_by_token_id = ${input.principal.tokenId}
    `;
    const quota = quotaRows[0];
    if (
      Number(quota?.pending_for_job ?? 0)
        >= maximumPendingSuggestionsPerJobAndToken
      || Number(quota?.pending_total ?? 0) >= maximumPendingSuggestionsPerToken
      || Number(quota?.submitted_last_day ?? 0)
        >= maximumDailySuggestionsPerToken
    ) {
      throw new JobSuggestionDatabaseError(
        "rate_limited",
        "This credential has reached the pending suggestion limit.",
      );
    }

    // Hold a row lock through insertion so archive/unpublish cannot resolve
    // the existing pending set and then race with a new suggestion. If an
    // archive wins first, READ COMMITTED rechecks the published predicate
    // after the wait and this submission fails cleanly.
    const publishedJobRows = await transaction`
      select id
      from jobs
      where id = ${input.jobId}
        and status = 'published'
      for share
    `;
    if (!publishedJobRows[0]) {
      throw new JobSuggestionDatabaseError(
        "not_found",
        "Published job not found.",
      );
    }

    const sourceKind =
      source.token_kind === "oauth_access" ? "oauth_access" : "personal_token";
    const sourceLabel =
      sourceKind === "oauth_access"
        ? String(source.client_name ?? "Connected AI agent").trim()
        : String(source.name ?? "Connected AI agent").trim();
    const rows = await transaction`
      insert into job_edit_suggestions (
        job_id,
        proposed_changes,
        base_values,
        derived_fields,
        rationale,
        evidence,
        confidence,
        base_job_updated_at,
        base_university_id,
        base_season_id,
        proposed_university_id,
        proposed_season_id,
        content_hash,
        request_hash,
        external_id,
        submitted_by_user_id,
        submitted_by_token_id,
        source_kind,
        source_label,
        source_oauth_client_id
      )
      select
        jobs.id,
        ${JSON.stringify(input.proposedChanges)}::text::jsonb,
        ${JSON.stringify(input.baseValues)}::text::jsonb,
        ${input.derivedFields},
        ${input.rationale},
        ${JSON.stringify(input.evidence)}::text::jsonb,
        ${input.confidence ?? null},
        ${input.baseJobUpdatedAt},
        ${input.baseUniversityId},
        ${input.baseSeasonId},
        ${input.proposedUniversityId},
        ${input.proposedSeasonId},
        ${input.contentHash},
        ${input.requestHash},
        ${input.externalId ?? null},
        ${input.principal.user.id},
        ${input.principal.tokenId},
        ${sourceKind},
        ${sourceLabel.slice(0, 160)},
        ${sourceKind === "oauth_access"
          ? String(source.oauth_client_id ?? "")
          : null}
      from jobs
      where jobs.id = ${input.jobId}
        and jobs.status = 'published'
      returning *
    `;
    if (!rows[0]) {
      throw new JobSuggestionDatabaseError(
        "not_found",
        "Published job not found.",
      );
    }

    const suggestion = mapJobEditSuggestion({
      ...rows[0],
      job_slug: input.jobSlug,
      reviewer_name: null,
    });
    await insertSuggestionAudit(transaction, {
      actorId: input.principal.user.id,
      action: "job.suggestion_submitted",
      suggestionId: suggestion.id,
      metadata: {
        jobId: input.jobId,
        fields: suggestionFields(input.proposedChanges),
        sourceKind,
      },
    });
    return suggestion;
  });
}

export async function listPendingJobEditSuggestionReviewSources(
  actor: PublicUser,
  jobId: string,
): Promise<PendingJobEditSuggestionReviewSource[]> {
  return listPendingJobEditSuggestionSources(actor, {
    jobId,
    limit: maximumPendingSuggestionsPerJob,
    offset: 0,
    operation: "moderation.job-suggestions",
  });
}

export async function listPendingJobEditSuggestionQueueSources(
  actor: PublicUser,
  options: {
    limit?: number;
    offset?: number;
  } = {},
): Promise<PendingJobEditSuggestionReviewSource[]> {
  return listPendingJobEditSuggestionSources(actor, {
    limit: clampInteger(
      options.limit,
      1,
      maximumSuggestionQueuePageSize,
      maximumPendingSuggestionsPerJob,
    ),
    offset: clampInteger(
      options.offset,
      0,
      maximumSuggestionQueueOffset,
      0,
    ),
    operation: "moderation.job-suggestion-queue",
  });
}

async function listPendingJobEditSuggestionSources(
  actor: PublicUser,
  {
    jobId,
    limit,
    offset,
    operation,
  }: {
    jobId?: string;
    limit: number;
    offset: number;
    operation: string;
  },
): Promise<PendingJobEditSuggestionReviewSource[]> {
  return executeQueryWithDeadline(operation, async (sql) => {
    const jobFilter = jobId
      ? sql`and job_edit_suggestions.job_id = ${jobId}`
      : sql``;
    const rows = await sql`
      with active_actor as materialized (
        select users.id, users.role
        from users
        where users.id = ${actor.id}
          and users.suspended_at is null
      )
      select
        job_edit_suggestions.*,
        jobs.slug as job_slug,
        reviewers.name as reviewer_name,
        jobs.position_name as current_position_name,
        coalesce(universities.name, jobs.university) as current_university,
        jobs.school_department as current_school_department,
        jobs.url as current_url,
        jobs.application_url as current_application_url,
        jobs.job_types as current_job_types,
        jobs.tenure_track as current_tenure_track,
        jobs.deadline as current_deadline,
        jobs.deadline_is_priority as current_deadline_is_priority,
        jobs.posted_on as current_posted_on,
        coalesce(universities.region, jobs.region) as current_region,
        jobs.university_id as current_university_id,
        jobs.season_id as current_season_id,
        seasons.slug as current_season_slug,
        (
          job_edit_suggestions.proposed_university_id is null
          or (
            proposed_universities.id is not null
            and proposed_universities.name =
              job_edit_suggestions.proposed_changes ->> 'university'
            and proposed_universities.region = coalesce(
              job_edit_suggestions.proposed_changes ->> 'region',
              job_edit_suggestions.base_values ->> 'region'
            )
          )
        ) as university_target_valid,
        (
          job_edit_suggestions.proposed_season_id is null
          or (
            proposed_seasons.id is not null
            and proposed_seasons.slug =
              job_edit_suggestions.proposed_changes ->> 'seasonSlug'
          )
        ) as season_target_valid,
        (
          not (job_edit_suggestions.proposed_changes ? 'seasonSlug')
          or exists (
            select 1
            from active_actor
            where active_actor.role in ('moderator', 'admin')
              or exists (
                select 1
                from season_moderators
                join seasons as destination_season
                  on destination_season.id = season_moderators.season_id
                where season_moderators.user_id = active_actor.id
                  and destination_season.slug =
                    job_edit_suggestions.proposed_changes ->> 'seasonSlug'
              )
          )
        ) as destination_authorized
      from job_edit_suggestions
      join jobs on jobs.id = job_edit_suggestions.job_id
      left join seasons on seasons.id = jobs.season_id
      left join universities on universities.id = jobs.university_id
      left join universities as proposed_universities
        on proposed_universities.id =
          job_edit_suggestions.proposed_university_id
      left join seasons as proposed_seasons
        on proposed_seasons.id = job_edit_suggestions.proposed_season_id
      left join users as reviewers
        on reviewers.id = job_edit_suggestions.reviewed_by
      where job_edit_suggestions.status = 'pending'
        ${jobFilter}
        and jobs.status = 'published'
        and exists (
          select 1
          from active_actor
          where active_actor.role in ('moderator', 'admin')
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = active_actor.id
                and season_moderators.season_id = jobs.season_id
            )
          )
      order by job_edit_suggestions.submitted_at, job_edit_suggestions.id
      limit ${limit}
      offset ${offset}
    `;
    return rows.map((row) => ({
      suggestion: mapJobEditSuggestion(row),
      currentValues: mapCurrentPublicValues(row),
      currentUniversityId: row.current_university_id
        ? String(row.current_university_id)
        : null,
      currentSeasonId: row.current_season_id
        ? String(row.current_season_id)
        : null,
      destinationAuthorized: Boolean(row.destination_authorized),
      universityTargetValid: Boolean(row.university_target_valid),
      seasonTargetValid: Boolean(row.season_target_valid),
    }));
  });
}

export async function reviewJobEditSuggestionInDatabase(
  actor: PublicUser,
  input: JobEditSuggestionReviewInput,
): Promise<JobEditSuggestionReviewResult & { waybackSourceUrl?: string }> {
  return withFreshTransaction("job-suggestions.review", async (transaction) => {
    const lookupRows = await transaction`
      select job_id
      from job_edit_suggestions
      where id = ${input.suggestionId}
      limit 1
    `;
    if (!lookupRows[0]) {
      throw new JobSuggestionDatabaseError(
        "not_found",
        "Suggestion not found.",
      );
    }
    const jobId = String(lookupRows[0].job_id);

    // Every flow that can resolve a pending suggestion locks the job first,
    // then the suggestion. This matches archive/unpublish ordering.
    const jobRows = await transaction`
      with active_actor as materialized (
        select users.id, users.role
        from users
        where users.id = ${actor.id}
          and users.suspended_at is null
        for share of users
      )
      select
        jobs.*,
        seasons.slug as current_season_slug,
        coalesce(universities.name, jobs.university) as current_university,
        coalesce(universities.region, jobs.region) as current_region
      from jobs
      left join seasons on seasons.id = jobs.season_id
      left join universities on universities.id = jobs.university_id
      where jobs.id = ${jobId}
        and exists (
          select 1
          from active_actor
          where active_actor.role in ('moderator', 'admin')
            or exists (
              select 1
              from season_moderators
              where season_moderators.user_id = active_actor.id
                and season_moderators.season_id = jobs.season_id
            )
        )
      for update of jobs
    `;
    const job = jobRows[0];
    if (!job) {
      throw new JobSuggestionDatabaseError(
        "forbidden",
        "You do not have permission to review this suggestion.",
      );
    }

    const suggestionRows = await transaction`
      select
        job_edit_suggestions.*,
        jobs.slug as job_slug,
        reviewers.name as reviewer_name
      from job_edit_suggestions
      join jobs on jobs.id = job_edit_suggestions.job_id
      left join users as reviewers
        on reviewers.id = job_edit_suggestions.reviewed_by
      where job_edit_suggestions.id = ${input.suggestionId}
        and job_edit_suggestions.job_id = ${jobId}
      for update of job_edit_suggestions
    `;
    if (!suggestionRows[0]) {
      throw new JobSuggestionDatabaseError(
        "not_found",
        "Suggestion not found.",
      );
    }
    const suggestion = mapJobEditSuggestion(suggestionRows[0]);
    if (suggestion.status !== "pending") {
      throw new JobSuggestionDatabaseError(
        "suggestion_already_resolved",
        "This suggestion has already been resolved.",
      );
    }

    const slug = String(job.slug);
    const previousSeasonSlug = String(job.current_season_slug ?? "");
    if (job.status !== "published") {
      await resolveSupersededSuggestion(
        transaction,
        actor.id,
        suggestion,
        "job_unavailable",
      );
      return {
        suggestionId: suggestion.id,
        status: "superseded",
        changedJob: false,
        slug,
        previousSeasonSlug,
        nextSeasonSlug: previousSeasonSlug,
        appliedFields: [],
        declinedFields: [],
      };
    }

    const currentValues = mapLockedJobPublicValues(job);
    const proposedFields = suggestionFields(suggestion.proposedChanges);
    const states = new Map(
      proposedFields.map((field) => [
        field,
        classifySuggestionField(
          suggestion.baseValues[field] ?? null,
          currentValues[field] ?? null,
          suggestion.proposedChanges[field] ?? null,
          field,
        ),
      ]),
    );
    if (
      proposedFields.length > 0
      && proposedFields.every((field) => states.get(field) === "already_current")
    ) {
      await resolveSupersededSuggestion(
        transaction,
        actor.id,
        suggestion,
        "already_current",
      );
      return {
        suggestionId: suggestion.id,
        status: "superseded",
        changedJob: false,
        slug,
        previousSeasonSlug,
        nextSeasonSlug: previousSeasonSlug,
        appliedFields: [],
        declinedFields: [],
      };
    }

    if (input.decision === "decline") {
      await transaction`
        update job_edit_suggestions
        set
          status = 'declined',
          declined_fields = ${proposedFields},
          review_reason = ${input.reason},
          review_note = ${input.note},
          reviewed_by = ${actor.id},
          reviewed_at = statement_timestamp(),
          resolved_at = statement_timestamp(),
          updated_at = statement_timestamp()
        where id = ${suggestion.id}
      `;
      await insertSuggestionAudit(transaction, {
        actorId: actor.id,
        action: "job.suggestion_declined",
        suggestionId: suggestion.id,
        metadata: {
          jobId,
          fields: proposedFields,
          reason: input.reason,
        },
      });
      return {
        suggestionId: suggestion.id,
        status: "declined",
        changedJob: false,
        slug,
        previousSeasonSlug,
        nextSeasonSlug: previousSeasonSlug,
        appliedFields: [],
        declinedFields: proposedFields,
      };
    }

    const requested = input.fields.filter((field) =>
      proposedFields.includes(field),
    );
    if (requested.length !== input.fields.length) {
      throw new JobSuggestionDatabaseError(
        "validation_error",
        "Select only fields proposed by this suggestion.",
      );
    }
    const expanded = expandSuggestionFieldSelection(requested, proposedFields);
    for (const field of expanded) {
      if (states.get(field) === "conflict") {
        throw new JobSuggestionDatabaseError(
          "suggestion_conflict",
          "The job changed while this suggestion was being reviewed.",
        );
      }
    }
    assertSelectedDependencyGuards({
      selectedFields: expanded,
      baseValues: suggestion.baseValues,
      currentValues,
      proposedFields,
      baseUniversityId: suggestion.baseUniversityId,
      currentUniversityId: job.university_id
        ? String(job.university_id)
        : null,
      baseSeasonId: suggestion.baseSeasonId,
      currentSeasonId: job.season_id ? String(job.season_id) : null,
    });
    const appliedFields = expanded.filter(
      (field) => states.get(field) === "ready",
    );
    if (appliedFields.length === 0) {
      throw new JobSuggestionDatabaseError(
        "suggestion_conflict",
        "None of the selected fields can be safely applied.",
      );
    }

    const selectedChanges = pickSuggestionChanges(
      suggestion.proposedChanges,
      appliedFields,
    );
    const updatePatch = await normalizeSuggestionPatchWith(
      transaction,
      selectedChanges,
      {
        proposedUniversityId: suggestion.proposedUniversityId,
        proposedSeasonId: suggestion.proposedSeasonId,
        expectedUniversityRegion:
          suggestion.proposedChanges.region
          ?? suggestion.baseValues.region
          ?? null,
      },
    );
    const validatedUpdatePatch = validateNormalizedSuggestionPatch(
      updatePatch,
    );
    let updateResult;
    try {
      updateResult = await updateJobByActorInTransaction(transaction, {
        actor,
        jobId,
        input: validatedUpdatePatch,
        expectedStatus: "published",
        authorizationMode: "moderation",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.startsWith("This job appears to already exist")) {
        throw new JobSuggestionDatabaseError("duplicate_job", message);
      }
      if (message === "You do not have permission to move this job to that season") {
        throw new JobSuggestionDatabaseError(
          "destination_forbidden",
          message,
        );
      }
      if (
        message === "The linked university determines this job's region"
        || message === "A priority deadline requires a deadline date"
      ) {
        throw new JobSuggestionDatabaseError("validation_error", message);
      }
      if (message === "Unable to edit this job") {
        throw new JobSuggestionDatabaseError("forbidden", message);
      }
      throw error;
    }

    const declinedFields = proposedFields.filter(
      (field) => !appliedFields.includes(field),
    );
    const status =
      declinedFields.length === 0 ? "accepted" : "partially_accepted";
    await transaction`
      update job_edit_suggestions
      set
        status = ${status},
        applied_changes = ${JSON.stringify(selectedChanges)}::text::jsonb,
        declined_fields = ${declinedFields},
        reviewed_by = ${actor.id},
        reviewed_at = statement_timestamp(),
        resolved_at = statement_timestamp(),
        updated_at = statement_timestamp()
      where id = ${suggestion.id}
    `;
    await insertSuggestionAudit(transaction, {
      actorId: actor.id,
      action: `job.suggestion_${status}`,
      suggestionId: suggestion.id,
      metadata: {
        jobId,
        appliedFields,
        declinedFields,
      },
    });
    return {
      suggestionId: suggestion.id,
      status,
      changedJob: true,
      slug: updateResult.slug,
      previousSeasonSlug: updateResult.previousSeasonSlug,
      nextSeasonSlug: updateResult.nextSeasonSlug,
      waybackSourceUrl: updateResult.waybackSourceUrl,
      appliedFields,
      declinedFields,
    };
  });
}

async function normalizeSuggestionPatchWith(
  sql: postgres.TransactionSql,
  changes: JobSuggestionChanges,
  {
    proposedUniversityId,
    proposedSeasonId,
    expectedUniversityRegion,
  }: {
    proposedUniversityId: string | null;
    proposedSeasonId: string | null;
    expectedUniversityRegion: PublicJobEditValue;
  },
): Promise<JobEditPatch> {
  const parsedChanges = jobSuggestionChangesSchema.safeParse(changes);
  if (!parsedChanges.success) {
    throw new JobSuggestionDatabaseError(
      "validation_error",
      "The selected changes no longer pass current suggestion validation.",
    );
  }
  const { seasonSlug, ...publicFields } = parsedChanges.data;
  const patch = { ...publicFields } as JobEditPatch;
  if (seasonSlug !== undefined) {
    if (!proposedSeasonId) {
      throw new JobSuggestionDatabaseError(
        "validation_error",
        "The suggestion is missing its normalized season target.",
      );
    }
    const seasonRows = await sql`
      select id, slug
      from seasons
      where id = ${proposedSeasonId}
      limit 1
      for share
    `;
    if (
      !seasonRows[0]
      || String(seasonRows[0].slug) !== seasonSlug
    ) {
      throw new JobSuggestionDatabaseError(
        "suggestion_conflict",
        "The suggested season changed in the directory while this suggestion was pending.",
      );
    }
    patch.seasonId = String(seasonRows[0].id);
  }

  if (parsedChanges.data.university !== undefined) {
    if (proposedUniversityId) {
      const universityRows = await sql`
        select id, name, region
        from universities
        where id = ${proposedUniversityId}
        limit 1
        for share
      `;
      const university = universityRows[0];
      if (
        !university
        || String(university.name) !== parsedChanges.data.university
        || typeof expectedUniversityRegion !== "string"
        || expectedUniversityRegion !== university.region
      ) {
        throw new JobSuggestionDatabaseError(
          "suggestion_conflict",
          "The suggested university changed in the directory while this suggestion was pending.",
        );
      }
      patch.universityId = String(university.id);
      patch.university = String(university.name);
      patch.region = university.region as JobEditPatch["region"];
    } else {
      patch.universityId = "";
    }
  }
  return patch;
}

function validateNormalizedSuggestionPatch(
  patch: JobEditPatch,
): JobEditPatch {
  const unlinkUniversity = patch.universityId === "";
  const { universityId, ...publicAndResolvedFields } = patch;
  const parsed = jobEditPatchSchema.safeParse(
    unlinkUniversity
      ? publicAndResolvedFields
      : { ...publicAndResolvedFields, universityId },
  );
  if (!parsed.success) {
    throw new JobSuggestionDatabaseError(
      "validation_error",
      "The selected changes no longer pass current job validation.",
    );
  }
  return unlinkUniversity
    ? { ...parsed.data, universityId: "" } as JobEditPatch
    : parsed.data;
}

function assertSelectedDependencyGuards({
  selectedFields,
  baseValues,
  currentValues,
  proposedFields,
  baseUniversityId,
  currentUniversityId,
  baseSeasonId,
  currentSeasonId,
}: {
  selectedFields: JobSuggestionField[];
  baseValues: JobSuggestionChanges;
  currentValues: JobSuggestionChanges;
  proposedFields: JobSuggestionField[];
  baseUniversityId: string | null;
  currentUniversityId: string | null;
  baseSeasonId: string | null;
  currentSeasonId: string | null;
}): void {
  const selectedGroups = new Set(
    selectedFields
      .map(suggestionDependencyGroup)
      .filter((group): group is NonNullable<typeof group> => Boolean(group)),
  );
  if (
    selectedGroups.has("university")
    && baseUniversityId !== currentUniversityId
  ) {
    throw new JobSuggestionDatabaseError(
      "suggestion_conflict",
      "The job's university relationship changed while this suggestion was pending.",
    );
  }
  if (
    selectedGroups.has("season")
    && baseSeasonId !== currentSeasonId
  ) {
    throw new JobSuggestionDatabaseError(
      "suggestion_conflict",
      "The job's season relationship changed while this suggestion was pending.",
    );
  }
  for (const field of jobSuggestionFields) {
    const group = suggestionDependencyGroup(field);
    if (
      !group
      || !selectedGroups.has(group)
      || proposedFields.includes(field)
      || !Object.prototype.hasOwnProperty.call(baseValues, field)
    ) {
      continue;
    }
    if (
      !publicJobEditValuesEqual(
        currentValues[field] ?? null,
        baseValues[field] ?? null,
        field,
      )
    ) {
      throw new JobSuggestionDatabaseError(
        "suggestion_conflict",
        "A related job field changed while this suggestion was pending.",
      );
    }
  }
}

async function resolveSupersededSuggestion(
  sql: postgres.TransactionSql,
  actorId: string,
  suggestion: JobEditSuggestionRecord,
  reason: string,
): Promise<void> {
  await sql`
    update job_edit_suggestions
    set
      status = 'superseded',
      resolved_at = statement_timestamp(),
      updated_at = statement_timestamp()
    where id = ${suggestion.id}
  `;
  await insertSuggestionAudit(sql, {
    actorId,
    action: "job.suggestion_superseded",
    suggestionId: suggestion.id,
    metadata: { jobId: suggestion.jobId, reason },
  });
}

async function insertSuggestionAudit(
  sql: postgres.TransactionSql,
  {
    actorId,
    action,
    suggestionId,
    metadata,
  }: {
    actorId: string | null;
    action: string;
    suggestionId: string;
    metadata: Record<string, unknown>;
  },
): Promise<void> {
  await sql`
    insert into audit_log (actor_id, action, entity_type, entity_id, metadata)
    values (
      ${actorId},
      ${action},
      'job_edit_suggestion',
      ${suggestionId},
      ${JSON.stringify(metadata)}::text::jsonb
    )
  `;
}

function mapJobEditSuggestion(
  row: Record<string, unknown>,
): JobEditSuggestionRecord {
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    jobSlug: String(row.job_slug),
    status: row.status as JobEditSuggestionRecord["status"],
    proposedChanges: asSuggestionChanges(row.proposed_changes),
    baseValues: asSuggestionChanges(row.base_values),
    derivedFields: asSuggestionFields(row.derived_fields),
    appliedChanges: asSuggestionChanges(row.applied_changes),
    declinedFields: asSuggestionFields(row.declined_fields),
    rationale: String(row.rationale),
    evidence: (Array.isArray(row.evidence) ? row.evidence : []) as JobSuggestionEvidence[],
    confidence:
      row.confidence === null || row.confidence === undefined
        ? null
        : Number(row.confidence),
    baseJobUpdatedAt: asIso(row.base_job_updated_at),
    baseUniversityId: row.base_university_id
      ? String(row.base_university_id)
      : null,
    baseSeasonId: row.base_season_id ? String(row.base_season_id) : null,
    proposedUniversityId: row.proposed_university_id
      ? String(row.proposed_university_id)
      : null,
    proposedSeasonId: row.proposed_season_id
      ? String(row.proposed_season_id)
      : null,
    contentHash: String(row.content_hash),
    requestHash: String(row.request_hash),
    externalId: row.external_id ? String(row.external_id) : null,
    submittedByUserId: row.submitted_by_user_id
      ? String(row.submitted_by_user_id)
      : null,
    submittedByTokenId: row.submitted_by_token_id
      ? String(row.submitted_by_token_id)
      : null,
    sourceKind: row.source_kind as JobEditSuggestionRecord["sourceKind"],
    sourceLabel: String(row.source_label),
    sourceOAuthClientId: row.source_oauth_client_id
      ? String(row.source_oauth_client_id)
      : null,
    reviewReason:
      (row.review_reason as JobEditSuggestionRecord["reviewReason"]) ?? null,
    reviewNote: String(row.review_note ?? ""),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewerName: row.reviewer_name ? String(row.reviewer_name) : null,
    reviewedAt: row.reviewed_at ? asIso(row.reviewed_at) : null,
    resolvedAt: row.resolved_at ? asIso(row.resolved_at) : null,
    submittedAt: asIso(row.submitted_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapCurrentPublicValues(
  row: Record<string, unknown>,
): JobSuggestionChanges {
  return {
    positionName: String(row.current_position_name),
    university: String(row.current_university),
    schoolDepartment: String(row.current_school_department ?? ""),
    url: String(row.current_url),
    applicationUrl: String(row.current_application_url ?? ""),
    type: (row.current_job_types ?? []) as string[],
    tenureTrack: String(row.current_tenure_track),
    deadline: asDate(row.current_deadline),
    deadlineIsPriority: Boolean(row.current_deadline_is_priority ?? false),
    postedOn: asDate(row.current_posted_on),
    region: String(row.current_region),
    seasonSlug: String(row.current_season_slug ?? ""),
  };
}

function mapLockedJobPublicValues(
  row: Record<string, unknown>,
): JobSuggestionChanges {
  const source: PublicJobEditValueSource = {
    positionName: String(row.position_name),
    university: String(row.current_university),
    schoolDepartment: String(row.school_department ?? ""),
    url: String(row.url),
    applicationUrl: String(row.application_url ?? ""),
    type: (row.job_types ?? []) as string[],
    tenureTrack: String(row.tenure_track),
    deadline: asDate(row.deadline),
    deadlineIsPriority: Boolean(row.deadline_is_priority ?? false),
    postedOn: asDate(row.posted_on),
    region: String(row.current_region),
    seasonSlug: String(row.current_season_slug ?? ""),
  };
  return getPublicJobEditValues(source);
}

function pickSuggestionChanges(
  changes: JobSuggestionChanges,
  fields: readonly JobSuggestionField[],
): JobSuggestionChanges {
  const result: JobSuggestionChanges = {};
  const target = result as Record<JobSuggestionField, PublicJobEditValue>;
  for (const field of fields) {
    const value = changes[field] as PublicJobEditValue | undefined;
    if (value !== undefined) target[field] = value;
  }
  return result;
}

function suggestionFields(
  changes: JobSuggestionChanges,
): JobSuggestionField[] {
  return jobSuggestionFields.filter((field) =>
    Object.prototype.hasOwnProperty.call(changes, field),
  );
}

function asSuggestionChanges(value: unknown): JobSuggestionChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const result: JobSuggestionChanges = {};
  const target = result as Record<JobSuggestionField, PublicJobEditValue>;
  for (const field of jobSuggestionFields) {
    if (!Object.prototype.hasOwnProperty.call(source, field)) continue;
    const candidate = source[field];
    if (
      candidate === null
      || typeof candidate === "string"
      || typeof candidate === "boolean"
      || (
        Array.isArray(candidate)
        && candidate.every((item) => typeof item === "string")
      )
    ) {
      target[field] = candidate as PublicJobEditValue;
    }
  }
  return result;
}

function asSuggestionFields(value: unknown): JobSuggestionField[] {
  if (!Array.isArray(value)) return [];
  return jobSuggestionFields.filter((field) => value.includes(field));
}

function asDate(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function clampInteger(
  value: number | undefined,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value ?? fallback)));
}

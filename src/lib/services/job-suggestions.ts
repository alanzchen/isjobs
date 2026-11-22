import type { ApiPrincipal } from "@/lib/api-auth";
import {
  ApiError,
  notFoundError,
  validationApiError,
} from "@/lib/api-errors";
import {
  findJobEditSuggestionByExternalId,
  getPublishedJobSuggestionSubmissionSource,
  insertJobEditSuggestion,
  JobSuggestionDatabaseError,
  listPendingJobEditSuggestionQueueSources,
  listPendingJobEditSuggestionReviewSources,
  reviewJobEditSuggestionInDatabase,
  type PendingJobEditSuggestionReviewSource,
} from "@/lib/db/job-suggestions";
import type {
  JobEditSuggestionReceipt,
  JobEditSuggestionReviewResult,
  PublicUser,
} from "@/lib/db/types";
import {
  apiJobSlugSchema,
  jobEditSuggestionSchema,
  jobSuggestionChangesSchema,
  jobSuggestionReviewSchema,
} from "@/lib/domain";
import {
  classifySuggestionField,
  createSuggestionContentHash,
  createSuggestionRequestHash,
  jobSuggestionFieldLabels,
  jobSuggestionFields,
  publicJobEditValuesEqual,
  suggestionDependencyGroup,
  type JobSuggestionChanges,
  type JobSuggestionField,
  type JobSuggestionFieldState,
  type ReviewableJobEditSuggestion,
} from "@/lib/job-suggestions";
import { getJobPermalink } from "@/lib/resource-links";
import { normalizePublicJobPatch } from "@/lib/services/jobs";
import { scheduleJobSnapshot } from "@/lib/services/wayback";

export async function submitJobEditSuggestion(
  principal: ApiPrincipal,
  slugInput: unknown,
  input: unknown,
): Promise<JobEditSuggestionReceipt> {
  const parsedSlug = apiJobSlugSchema.safeParse(slugInput);
  if (!parsedSlug.success) {
    throw validationApiError(parsedSlug.error);
  }
  const parsedInput = jobEditSuggestionSchema.safeParse(input);
  if (!parsedInput.success) {
    throw validationApiError(parsedInput.error);
  }

  if (parsedInput.data.externalId) {
    const existing = await findJobEditSuggestionByExternalId(
      principal,
      parsedInput.data.externalId,
    );
    if (existing) {
      const retryHash = await createSuggestionRequestHash({
        jobId: existing.jobId,
        proposedChanges: parsedInput.data.changes,
        rationale: parsedInput.data.rationale,
        evidence: parsedInput.data.evidence,
        confidence: parsedInput.data.confidence,
      });
      if (
        existing.jobSlug !== parsedSlug.data
        || existing.requestHash !== retryHash
      ) {
        throw new ApiError(
          409,
          "idempotency_conflict",
          "This external ID was already used for a different suggestion.",
        );
      }
      return toSuggestionReceipt(existing);
    }
  }

  const normalized = await normalizePublicJobPatch(
    parsedInput.data.changes,
  );
  const job = await getPublishedJobSuggestionSubmissionSource(
    parsedSlug.data,
  );
  if (!job) {
    throw notFoundError("Job");
  }
  const currentValues = job.currentValues;
  if (
    normalized.publicChanges.region !== undefined
    && normalized.publicChanges.university === undefined
    && job.universityId
    && !publicJobEditValuesEqual(
      normalized.publicChanges.region,
      currentValues.region ?? null,
      "region",
    )
  ) {
    throw new ApiError(
      422,
      "validation_error",
      "The linked university determines this job's region.",
    );
  }
  const resultingDeadline =
    normalized.publicChanges.deadline ?? currentValues.deadline ?? "";
  const resultingDeadlineIsPriority =
    normalized.publicChanges.deadlineIsPriority
      ?? currentValues.deadlineIsPriority
      ?? false;
  if (resultingDeadlineIsPriority && !resultingDeadline) {
    throw new ApiError(
      422,
      "validation_error",
      "A priority deadline requires a deadline date.",
    );
  }
  const proposedChanges = removeNoEffectFields(
    normalized.publicChanges,
    currentValues,
  );
  const proposedFields = suggestionFields(proposedChanges);
  if (proposedFields.length === 0) {
    throw new ApiError(
      422,
      "suggestion_no_effect",
      "The proposed values already match this job.",
    );
  }

  const baseFields = expandBaseSnapshotFields(proposedFields);
  const baseValues = pickSuggestionChanges(currentValues, baseFields);
  const derivedFields = normalized.derivedFields.filter((field) =>
    proposedFields.includes(field),
  );
  const [contentHash, requestHash] = await Promise.all([
    createSuggestionContentHash({
      jobId: job.id,
      proposedChanges,
    }),
    createSuggestionRequestHash({
      jobId: job.id,
      proposedChanges: parsedInput.data.changes,
      rationale: parsedInput.data.rationale,
      evidence: parsedInput.data.evidence,
      confidence: parsedInput.data.confidence,
    }),
  ]);

  try {
    const suggestion = await insertJobEditSuggestion({
      principal,
      jobId: job.id,
      jobSlug: job.slug,
      proposedChanges,
      baseValues,
      derivedFields,
      rationale: parsedInput.data.rationale,
      evidence: parsedInput.data.evidence,
      confidence: parsedInput.data.confidence,
      externalId: parsedInput.data.externalId,
      baseJobUpdatedAt: job.updatedAt,
      baseUniversityId: job.universityId,
      baseSeasonId: job.seasonId,
      proposedUniversityId:
        proposedFields.includes("university")
        && normalized.patch.universityId
          ? normalized.patch.universityId
          : null,
      proposedSeasonId:
        proposedFields.includes("seasonSlug")
        && normalized.patch.seasonId
          ? normalized.patch.seasonId
          : null,
      contentHash,
      requestHash,
    });
    return toSuggestionReceipt(suggestion);
  } catch (error) {
    throw mapSubmissionError(error);
  }
}

function toSuggestionReceipt(
  suggestion: Pick<
    Awaited<ReturnType<typeof insertJobEditSuggestion>>,
    "id" | "jobSlug" | "submittedAt"
  >,
): JobEditSuggestionReceipt {
  return {
    id: suggestion.id,
    jobSlug: suggestion.jobSlug,
    status: "pending",
    submittedAt: suggestion.submittedAt,
    permalink: getJobPermalink(suggestion.jobSlug),
  };
}

export async function listPendingJobEditSuggestionsForModerator(
  actor: PublicUser,
  jobId: string,
): Promise<ReviewableJobEditSuggestion[]> {
  const sources = await listPendingJobEditSuggestionReviewSources(
    actor,
    jobId,
  );
  return sources.map(toReviewableJobEditSuggestion);
}

export type ModerationJobEditSuggestionQueueItem = {
  job: {
    id: string;
    slug: string;
    positionName: string;
    university: string;
    seasonSlug: string;
  };
  suggestion: ReviewableJobEditSuggestion;
};

export async function listPendingJobEditSuggestionQueueForModerator(
  actor: PublicUser,
  options: {
    limit?: number;
    offset?: number;
  } = {},
): Promise<ModerationJobEditSuggestionQueueItem[]> {
  const sources = await listPendingJobEditSuggestionQueueSources(
    actor,
    options,
  );
  return sources.map((source) => ({
    job: {
      id: source.suggestion.jobId,
      slug: source.suggestion.jobSlug,
      positionName: String(
        source.currentValues.positionName ?? "Untitled job",
      ),
      university: String(
        source.currentValues.university ?? "Institution not specified",
      ),
      seasonSlug: String(source.currentValues.seasonSlug ?? ""),
    },
    suggestion: toReviewableJobEditSuggestion(source),
  }));
}

function toReviewableJobEditSuggestion({
  suggestion,
  currentValues,
  currentUniversityId,
  currentSeasonId,
  destinationAuthorized,
  universityTargetValid,
  seasonTargetValid,
}: PendingJobEditSuggestionReviewSource): ReviewableJobEditSuggestion {
  const proposedFields = suggestionFields(suggestion.proposedChanges);
  const fieldStates = new Map<
    JobSuggestionField,
    JobSuggestionFieldState
  >(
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
  if (!destinationAuthorized && fieldStates.has("seasonSlug")) {
    fieldStates.set("seasonSlug", "invalid");
  }
  if (!jobSuggestionChangesSchema.safeParse(
    suggestion.proposedChanges,
  ).success) {
    for (const field of proposedFields) {
      fieldStates.set(field, "invalid");
    }
  }
  markRelationshipDrift({
    fieldStates,
    proposedFields,
    group: "university",
    drifted: currentUniversityId !== suggestion.baseUniversityId,
    targetValid: universityTargetValid,
  });
  markRelationshipDrift({
    fieldStates,
    proposedFields,
    group: "season",
    drifted: currentSeasonId !== suggestion.baseSeasonId,
    targetValid: seasonTargetValid,
  });

  for (const group of ["university", "deadline", "season"] as const) {
    const fields = proposedFields.filter(
      (field) => suggestionDependencyGroup(field) === group,
    );
    if (fields.length === 0) continue;
    const proposedConflict = fields.some(
      (field) => fieldStates.get(field) === "conflict",
    );
    const guardConflict = jobSuggestionFields.some((field) => {
      if (
        suggestionDependencyGroup(field) !== group
        || proposedFields.includes(field)
        || !Object.prototype.hasOwnProperty.call(
          suggestion.baseValues,
          field,
        )
      ) {
        return false;
      }
      return !publicJobEditValuesEqual(
        currentValues[field] ?? null,
        suggestion.baseValues[field] ?? null,
        field,
      );
    });
    if (proposedConflict || guardConflict) {
      for (const field of fields) {
        if (fieldStates.get(field) === "ready") {
          fieldStates.set(field, "conflict");
        }
      }
    }
  }

  return {
    id: suggestion.id,
    jobId: suggestion.jobId,
    jobSlug: suggestion.jobSlug,
    sourceKind: suggestion.sourceKind,
    sourceLabel: suggestion.sourceLabel,
    submittedAt: suggestion.submittedAt,
    rationale: suggestion.rationale,
    evidence: suggestion.evidence,
    ...(suggestion.confidence === null
      ? {}
      : { confidence: suggestion.confidence }),
    fields: proposedFields.map((field) => ({
      field,
      label: jobSuggestionFieldLabels[field],
      baseValue: suggestion.baseValues[field] ?? null,
      currentValue: currentValues[field] ?? null,
      proposedValue: suggestion.proposedChanges[field] ?? null,
      state: fieldStates.get(field) ?? "invalid",
      derived: suggestion.derivedFields.includes(field),
      ...(suggestionDependencyGroup(field)
        ? { dependencyGroup: suggestionDependencyGroup(field) }
        : {}),
    })),
  };
}

function markRelationshipDrift({
  fieldStates,
  proposedFields,
  group,
  drifted,
  targetValid,
}: {
  fieldStates: Map<JobSuggestionField, JobSuggestionFieldState>;
  proposedFields: JobSuggestionField[];
  group: "university" | "season";
  drifted: boolean;
  targetValid: boolean;
}): void {
  for (const field of proposedFields) {
    if (
      suggestionDependencyGroup(field) !== group
      || fieldStates.get(field) !== "ready"
    ) {
      continue;
    }
    if (!targetValid) {
      fieldStates.set(field, "invalid");
    } else if (drifted) {
      fieldStates.set(field, "conflict");
    }
  }
}

export async function reviewJobEditSuggestion(
  actor: PublicUser,
  input: unknown,
): Promise<JobEditSuggestionReviewResult> {
  const parsed = jobSuggestionReviewSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  try {
    const { waybackSourceUrl, ...result } = await reviewJobEditSuggestionInDatabase(actor, parsed.data);
    if (result.changedJob && waybackSourceUrl) scheduleJobSnapshot(waybackSourceUrl);
    return result;
  } catch (error) {
    if (!(error instanceof JobSuggestionDatabaseError)) {
      throw error;
    }
    switch (error.code) {
      case "not_found":
        throw notFoundError("Suggestion");
      case "forbidden":
      case "destination_forbidden":
        throw new ApiError(403, error.code, error.message);
      case "validation_error":
        throw new ApiError(422, error.code, error.message);
      case "duplicate_job":
      case "suggestion_already_resolved":
      case "suggestion_conflict":
      case "suggestion_unavailable":
        throw new ApiError(409, error.code, error.message);
      default:
        throw error;
    }
  }
}

function removeNoEffectFields(
  proposed: JobSuggestionChanges,
  current: JobSuggestionChanges,
): JobSuggestionChanges {
  const result: JobSuggestionChanges = {};
  for (const field of suggestionFields(proposed)) {
    if (
      publicJobEditValuesEqual(
        proposed[field] ?? null,
        current[field] ?? null,
        field,
      )
    ) {
      continue;
    }
    Object.assign(result, { [field]: proposed[field] });
  }
  return result;
}

function expandBaseSnapshotFields(
  proposedFields: JobSuggestionField[],
): JobSuggestionField[] {
  const fields = new Set(proposedFields);
  if (
    proposedFields.includes("university")
    || proposedFields.includes("region")
  ) {
    fields.add("university");
    fields.add("region");
  }
  if (
    proposedFields.includes("deadline")
    || proposedFields.includes("deadlineIsPriority")
  ) {
    fields.add("deadline");
    fields.add("deadlineIsPriority");
  }
  return jobSuggestionFields.filter((field) => fields.has(field));
}

function pickSuggestionChanges(
  changes: JobSuggestionChanges,
  fields: JobSuggestionField[],
): JobSuggestionChanges {
  return Object.fromEntries(
    fields
      .filter((field) =>
        Object.prototype.hasOwnProperty.call(changes, field),
      )
      .map((field) => [field, changes[field]]),
  ) as JobSuggestionChanges;
}

function suggestionFields(
  changes: JobSuggestionChanges,
): JobSuggestionField[] {
  return jobSuggestionFields.filter((field) =>
    Object.prototype.hasOwnProperty.call(changes, field),
  );
}

function mapSubmissionError(error: unknown): Error {
  if (!(error instanceof JobSuggestionDatabaseError)) {
    return error instanceof Error ? error : new Error("Suggestion submission failed");
  }
  switch (error.code) {
    case "credential_inactive":
      return new ApiError(401, "invalid_token", error.message);
    case "not_found":
      return notFoundError("Job");
    case "duplicate_suggestion":
    case "idempotency_conflict":
      return new ApiError(409, error.code, error.message);
    case "rate_limited":
      return new ApiError(429, error.code, error.message);
    default:
      return error;
  }
}

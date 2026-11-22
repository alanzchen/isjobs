import { ZodError } from "zod";

import { ApiError, notFoundError, validationApiError } from "@/lib/api-errors";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getJobById,
  getPublishedJobBySlug,
  getSeasonBySlug,
  getUniversityById,
  insertJobSubmission,
  listPublishedJobs,
  listSeasons,
  unpublishJobByActor,
  updateJobByModerator,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import {
  apiJobFiltersSchema,
  apiJobSlugSchema,
  jobEditPatchSchema,
  jobSubmissionSchema,
  type ApiJobFilters,
  type JobEditPatch,
} from "@/lib/domain";
import type {
  JobSuggestionChanges,
  JobSuggestionField,
} from "@/lib/job-suggestions";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";
import { toPublicJobRecord } from "@/lib/public-records";
import {
  getJobPermalink,
  getSeasonPermalink,
  getSubmissionPermalink,
} from "@/lib/resource-links";
import { scheduleJobSnapshot } from "@/lib/services/wayback";
import { createJobSubmission } from "@/lib/workflows";

type ApiJobStatus = "pending" | "published" | "archived" | "rejected";

type ApiJobDecoration = {
  status: ApiJobStatus;
  permalink: string | null;
  seasonPermalink: string | null;
};

export type ApiJobRecord = PublicJobRecord & ApiJobDecoration;
export type ApiJobDetailRecord = PublicJobDetailRecord & ApiJobDecoration;

export type ApiSubmittedJobRecord = ApiJobRecord & {
  submissionPermalink: string;
};

export type ApiJobUnpublishResult = {
  slug: string;
  status: "archived";
  permalink: null;
  seasonPermalink: string | null;
};

export async function listApiJobs(input: unknown = {}): Promise<ApiJobRecord[]> {
  const filters = parseFilters(input);
  return (await listPublishedJobs(filters)).map((job) => decorateJob(job, "published"));
}

export async function getApiJobBySlug(input: unknown): Promise<ApiJobDetailRecord> {
  const slug = parseJobSlug(input);
  const job = await getPublishedJobBySlug(slug);
  if (!job) {
    throw notFoundError("Job");
  }
  return decorateJob(job, "published");
}

export async function updateJobForActor(
  actor: PublicUser,
  slugInput: unknown,
  input: unknown,
): Promise<ApiJobDetailRecord> {
  const slug = parseJobSlug(slugInput);
  const parsedPatch = jobEditPatchSchema.safeParse(input);
  if (!parsedPatch.success) {
    throw validationApiError(parsedPatch.error);
  }

  const publishedJob = await getPublishedJobBySlug(slug);
  if (!publishedJob) {
    throw notFoundError("Job");
  }

  const normalized = await normalizePublicJobPatch(parsedPatch.data);
  let result: Awaited<ReturnType<typeof updateJobByModerator>>;
  try {
    result = await updateJobByModerator({
      actor,
      jobId: publishedJob.id,
      input: normalized.patch,
      expectedStatus: "published",
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("This job appears to already exist")) {
      throw new ApiError(409, "duplicate_job", error.message);
    }
    if (error instanceof Error && error.message === "Published job not found") {
      throw notFoundError("Job");
    }
    if (
      error instanceof Error &&
      (error.message === "The linked university determines this job's region" ||
        error.message === "A priority deadline requires a deadline date")
    ) {
      throw new ApiError(422, "validation_error", error.message);
    }
    if (
      error instanceof Error &&
      (error.message === "Unable to edit this job" ||
        error.message === "You do not have permission to move this job to that season")
    ) {
      throw new ApiError(
        403,
        "forbidden",
        "You do not have permission to edit this job.",
      );
    }
    throw error;
  }

  if (!result.publishedJob) {
    throw new Error("The job update did not return a published record");
  }
  if (result.waybackSourceUrl) scheduleJobSnapshot(result.waybackSourceUrl);
  return decorateJob(result.publishedJob, "published");
}

export async function unpublishJobForActor(
  actor: PublicUser,
  slugInput: unknown,
): Promise<ApiJobUnpublishResult> {
  const slug = parseJobSlug(slugInput);
  const publishedJob = await getPublishedJobBySlug(slug);
  if (!publishedJob) {
    throw notFoundError("Job");
  }

  let result: Awaited<ReturnType<typeof unpublishJobByActor>>;
  try {
    result = await unpublishJobByActor({ actor, jobId: publishedJob.id });
  } catch (error) {
    if (error instanceof Error && error.message === "Published job not found") {
      throw notFoundError("Job");
    }
    if (error instanceof Error && error.message === "Unable to unpublish this job") {
      throw new ApiError(
        403,
        "forbidden",
        "You do not have permission to unpublish this job.",
      );
    }
    throw error;
  }

  return {
    slug: result.slug,
    status: "archived",
    permalink: null,
    seasonPermalink: result.seasonSlug ? getSeasonPermalink(result.seasonSlug) : null,
  };
}

export async function submitJobForActor(actor: PublicUser, input: unknown): Promise<ApiSubmittedJobRecord> {
  try {
    const parsed = jobSubmissionSchema.parse(input);
    const [currentSeason, seasons, selectedUniversity, matchedUniversity] = await Promise.all([
      parsed.seasonId ? undefined : getCurrentSeason(),
      parsed.seasonId ? listSeasons() : Promise.resolve([]),
      parsed.universityId ? getUniversityById(parsed.universityId) : undefined,
      parsed.universityId ? undefined : findUniversityByNameOrAlias(parsed.university),
    ]);

    if (parsed.seasonId && !seasons.some((season) => season.id === parsed.seasonId)) {
      throw new ApiError(422, "validation_error", "The selected season does not exist.");
    }
    if (parsed.universityId && !selectedUniversity) {
      throw new ApiError(422, "validation_error", "The selected university does not exist.");
    }

    const university = selectedUniversity ?? matchedUniversity;
    const normalized = {
      ...parsed,
      seasonId: parsed.seasonId || currentSeason?.id || "",
      universityId: university?.id ?? "",
      university: university?.name ?? parsed.university,
      region: university?.region ?? parsed.region,
    };
    const result = await createJobSubmission({
      actor: { id: actor.id, role: actor.role },
      // The repository performs the authoritative duplicate check under a
      // transaction-scoped season lock. Avoid scanning the same season once
      // here and then again for the atomic recheck.
      existingJobs: [],
      input: normalized,
    });
    const saved = await insertJobSubmission(result);
    const complete = (await getJobById(saved.id)) ?? saved;
    return {
      ...decorateJob(toPublicJobRecord(complete), complete.status),
      submissionPermalink: getSubmissionPermalink(),
    };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof ZodError) {
      throw validationApiError(error);
    }
    if (error instanceof Error && error.message.startsWith("This job appears to already exist")) {
      throw new ApiError(409, "duplicate_job", error.message);
    }
    throw error;
  }
}

function decorateJob<T extends PublicJobRecord>(
  job: T,
  status: ApiJobStatus,
): T & ApiJobDecoration {
  return {
    ...job,
    status,
    permalink: status === "published" && job.slug ? getJobPermalink(job.slug) : null,
    seasonPermalink: job.seasonSlug ? getSeasonPermalink(job.seasonSlug) : null,
  };
}

function parseFilters(input: unknown): ApiJobFilters {
  const parsed = apiJobFiltersSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  return parsed.data;
}

function parseJobSlug(input: unknown): string {
  const parsed = apiJobSlugSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  return parsed.data;
}

export type NormalizedPublicJobPatch = {
  patch: JobEditPatch;
  publicChanges: JobSuggestionChanges;
  derivedFields: JobSuggestionField[];
};

export async function normalizePublicJobPatch(
  patch: JobEditPatch,
): Promise<NormalizedPublicJobPatch> {
  const { seasonSlug, ...fields } = patch;
  let normalized: JobEditPatch = fields;
  const publicChanges = Object.fromEntries(
    Object.entries(fields).filter(
      ([field]) => field !== "seasonId" && field !== "universityId",
    ),
  ) as JobSuggestionChanges;
  const derivedFields: JobSuggestionField[] = [];
  if (seasonSlug) {
    const season = await getSeasonBySlug(seasonSlug);
    if (!season) {
      throw new ApiError(422, "validation_error", "The selected season does not exist.");
    }
    normalized = { ...fields, seasonId: season.id };
    publicChanges.seasonSlug = season.slug;
  } else if (fields.seasonId) {
    const seasons = await listSeasons();
    const season = seasons.find((candidate) => candidate.id === fields.seasonId);
    if (!season) {
      throw new ApiError(422, "validation_error", "The selected season does not exist.");
    }
    publicChanges.seasonSlug = season.slug;
  }

  let university;
  if (normalized.universityId) {
    university = await getUniversityById(normalized.universityId);
    if (!university) {
      throw new ApiError(422, "validation_error", "The selected university does not exist.");
    }
  } else if (normalized.university !== undefined) {
    university = await findUniversityByNameOrAlias(normalized.university);
  }

  if (university) {
    if (normalized.region !== undefined && normalized.region !== university.region) {
      throw new ApiError(
        422,
        "validation_error",
        "The linked university determines this job's region.",
      );
    }
    publicChanges.university = university.name;
    publicChanges.region = university.region;
    if (patch.region === undefined) {
      derivedFields.push("region");
    }
    normalized = {
      ...normalized,
      universityId: university.id,
      university: university.name,
      region: university.region,
    };
  } else if (normalized.university !== undefined) {
    normalized = { ...normalized, universityId: "" };
  }
  return { patch: normalized, publicChanges, derivedFields };
}

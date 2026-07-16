import { ZodError } from "zod";

import { ApiError, notFoundError, validationApiError } from "@/lib/api-errors";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getJobById,
  getPublishedJobBySlug,
  getUniversityById,
  insertJobSubmission,
  listPublishedJobs,
  listSeasons,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import {
  apiJobFiltersSchema,
  apiJobSlugSchema,
  jobSubmissionSchema,
  type ApiJobFilters,
} from "@/lib/domain";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";
import { toPublicJobRecord } from "@/lib/public-records";
import {
  getJobPermalink,
  getSeasonPermalink,
  getSubmissionPermalink,
} from "@/lib/resource-links";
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

export async function listApiJobs(input: unknown = {}): Promise<ApiJobRecord[]> {
  const filters = parseFilters(input);
  return (await listPublishedJobs(filters)).map((job) => decorateJob(job, "published"));
}

export async function getApiJobBySlug(input: unknown): Promise<ApiJobDetailRecord> {
  const parsed = apiJobSlugSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  const job = await getPublishedJobBySlug(parsed.data);
  if (!job) {
    throw notFoundError("Job");
  }
  return decorateJob(job, "published");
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

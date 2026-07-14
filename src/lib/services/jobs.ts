import { ZodError } from "zod";

import { ApiError, validationApiError } from "@/lib/api-errors";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getExistingJobIdentities,
  getJobById,
  getUniversityById,
  insertJobSubmission,
  listPublishedJobs,
  listSeasons,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import {
  apiJobFiltersSchema,
  jobSubmissionSchema,
  type ApiJobFilters,
} from "@/lib/domain";
import type { PublicJobRecord } from "@/lib/public-records";
import { toPublicJobRecord } from "@/lib/public-records";
import { createJobSubmission } from "@/lib/workflows";

export type ApiJobRecord = PublicJobRecord & { status: "pending" | "published" | "archived" | "rejected" };

export async function listApiJobs(input: unknown = {}): Promise<ApiJobRecord[]> {
  const filters = parseFilters(input);
  return (await listPublishedJobs(filters)).map((job) => ({ ...job, status: "published" }));
}

export async function submitJobForActor(actor: PublicUser, input: unknown): Promise<ApiJobRecord> {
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
      existingJobs: await getExistingJobIdentities(normalized.seasonId || null),
      input: normalized,
    });
    const saved = await insertJobSubmission(result);
    const complete = (await getJobById(saved.id)) ?? saved;
    return { ...toPublicJobRecord(complete), status: complete.status };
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

function parseFilters(input: unknown): ApiJobFilters {
  const parsed = apiJobFiltersSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  return parsed.data;
}

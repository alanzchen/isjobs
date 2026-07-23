"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import type { ModerationActionState } from "@/lib/action-states";
import { getCurrentUser, requireModerator, requireUser } from "@/lib/auth";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getSeasonBySlug,
  insertApplication,
  insertJobSubmission,
  moderateJob,
  updateJobByModerator,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { jobEditSchema, jobSubmissionSchema, uuidSchema } from "@/lib/domain";
import type { JobEditActionState, JobEditFieldErrors, JobEditValues } from "@/lib/job-edit-state";
import type {
  JobSubmissionActionState,
  JobSubmissionFieldErrors,
  JobSubmissionValues,
} from "@/lib/job-submission-state";
import { publicJobsCacheTag } from "@/lib/public-cache-tags";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";
import { createJobSubmission, createPrivateJobApplicationDraft } from "@/lib/workflows";

export async function submitJobAction(
  _previousState: JobSubmissionActionState,
  formData: FormData,
): Promise<JobSubmissionActionState> {
  const isPublicSubmission = formData.get("submissionMode") === "public_immediate";
  const user = isPublicSubmission ? await getCurrentUser() : await requireUser();
  const values = readJobSubmissionValues(formData);
  const [currentSeason, university] = await Promise.all([
    getCurrentSeason(),
    findUniversityByNameOrAlias(String(formData.get("university") ?? "")),
  ]);
  const { keepPrivate, applicationUrlSameAsOriginal, ...submissionValues } = values;
  const requestedTrackerSeasonSlug = String(formData.get("trackerSeasonSlug") ?? "").trim();
  const trackerSeason = keepPrivate && requestedTrackerSeasonSlug
    ? await getSeasonBySlug(requestedTrackerSeasonSlug)
    : currentSeason;
  if (keepPrivate && !trackerSeason) {
    return {
      status: "error",
      message: "Select a valid tracker season and try again.",
      fieldErrors: {},
      values,
    };
  }
  const input = {
    seasonId: (keepPrivate ? trackerSeason : currentSeason)?.id ?? "",
    universityId: university?.id ?? "",
    ...submissionValues,
    applicationUrl: applicationUrlSameAsOriginal ? "" : values.applicationUrl,
    university: university?.name ?? values.university,
    region: university?.region ?? values.region,
  };

  const parsed = jobSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields and try again.",
      fieldErrors: jobSubmissionFieldErrors(parsed.error.issues),
      values,
    };
  }
  const normalizedInput = {
    ...parsed.data,
    applicationUrl: applicationUrlSameAsOriginal ? parsed.data.url : parsed.data.applicationUrl,
  };

  if (keepPrivate && !user) {
    return {
      status: "error",
      message: "Sign in to save this job privately.",
      fieldErrors: {},
      values,
    };
  }

  let destination: string;
  try {
    if (keepPrivate) {
      const application = createPrivateJobApplicationDraft({
        actor: { id: user!.id, role: user!.role },
        input: normalizedInput,
      });
      const savedApplication = await insertApplication(application);
      revalidatePath("/dashboard/tracker");
      destination = `/dashboard/tracker/${savedApplication.id}?season=${encodeURIComponent(savedApplication.seasonSlug)}`;
    } else {
      const result = await createJobSubmission({
        actor: user ? { id: user.id, role: user.role } : undefined,
        existingJobs: [],
        input: normalizedInput,
      });
      await insertJobSubmission(result);
      updateTag(publicJobsCacheTag);
      await invalidateVercelCdnTag(publicJobsCacheTag);
      revalidatePath("/");
      revalidatePath("/jobs");
      if (currentSeason) {
        revalidatePath(`/seasons/${currentSeason.slug}`);
      }
      destination = `/jobs/${result.slug}`;
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("This job appears to already exist")) {
      return {
        status: "error",
        message: "This job appears to already exist",
        fieldErrors: {},
        values,
      };
    }

    const correlationId = randomUUID();
    console.error("Unexpected job submission failure", { correlationId, error });
    return {
      status: "error",
      message: `Unable to submit this job. Reference: ${correlationId}`,
      fieldErrors: {},
      values,
    };
  }

  redirect(destination);
}

export async function approveJobAction(
  _previousState: ModerationActionState,
  formData: FormData,
): Promise<ModerationActionState> {
  return runModerationAction("approve", formData);
}

export async function rejectJobAction(
  _previousState: ModerationActionState,
  formData: FormData,
): Promise<ModerationActionState> {
  return runModerationAction("reject", formData);
}

export async function archiveJobAction(
  _previousState: ModerationActionState,
  formData: FormData,
): Promise<ModerationActionState> {
  return runModerationAction("archive", formData);
}

export async function reopenJobAction(
  _previousState: ModerationActionState,
  formData: FormData,
): Promise<ModerationActionState> {
  return runModerationAction("reopen", formData);
}

export async function republishJobAction(
  _previousState: ModerationActionState,
  formData: FormData,
): Promise<ModerationActionState> {
  return runModerationAction("republish", formData);
}

export async function updateModerationJobAction(
  previousState: JobEditActionState,
  formData: FormData,
): Promise<JobEditActionState> {
  return updateJobActionForActor(previousState, formData, requireModerator, "/moderation/jobs");
}

export async function updateSubmittedJobAction(
  previousState: JobEditActionState,
  formData: FormData,
): Promise<JobEditActionState> {
  return updateJobActionForActor(previousState, formData, requireUser, "/dashboard/submissions");
}

async function updateJobActionForActor(
  previousState: JobEditActionState,
  formData: FormData,
  requireActor: () => Promise<PublicUser>,
  collectionPath: string,
): Promise<JobEditActionState> {
  const parsedJobId = uuidSchema.safeParse(String(formData.get("jobId") ?? ""));
  const values = readJobEditValues(formData);
  const { applicationUrlSameAsOriginal, ...editValues } = values;

  try {
    const actor = await requireActor();
    const university = await findUniversityByNameOrAlias(values.university);
    const parsed = jobEditSchema.safeParse({
      ...editValues,
      applicationUrl: applicationUrlSameAsOriginal ? "" : values.applicationUrl,
      universityId: university?.id ?? "",
      university: university?.name ?? values.university,
      region: university?.region ?? values.region,
    });
    if (!parsedJobId.success || !parsed.success) {
      return {
        status: "error",
        message: "Check the highlighted fields and try again.",
        fieldErrors: parsed.success ? {} : jobEditFieldErrors(parsed.error.issues),
        values,
      };
    }
    const normalizedInput = {
      ...parsed.data,
      applicationUrl: applicationUrlSameAsOriginal ? parsed.data.url : parsed.data.applicationUrl,
    };
    const result = await updateJobByModerator({ actor, jobId: parsedJobId.data, input: normalizedInput });
    await invalidatePublicJobViews({
      slug: result.slug,
      seasonSlugs: [result.previousSeasonSlug, result.nextSeasonSlug],
    });
    revalidatePath(collectionPath);
    return {
      status: "success",
      message: "Job updated.",
      fieldErrors: {},
      values: {
        ...values,
        applicationUrl: normalizedInput.applicationUrl,
        university: parsed.data.university,
        region: parsed.data.region,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (
      message === "Unable to edit this job" ||
      message === "You do not have permission to move this job to that season" ||
      message === "You do not have permission to moderate jobs" ||
      message.startsWith("This job appears to already exist")
    ) {
      return { status: "error", message, fieldErrors: {}, values };
    }
    const reference = randomUUID();
    console.error("Unexpected job edit failure", { reference, error });
    return {
      status: "error",
      message: `Unable to update job. Reference: ${reference}`,
      fieldErrors: {},
      values: previousState.status === "success" ? previousState.values : values,
    };
  }
}

async function runModerationAction(
  action: "approve" | "archive" | "reject" | "reopen" | "republish",
  formData: FormData,
): Promise<ModerationActionState> {
  const parsedJobId = uuidSchema.safeParse(String(formData.get("jobId") ?? ""));
  if (!parsedJobId.success) {
    return { status: "error", message: "This moderation request is invalid. Refresh and try again." };
  }

  try {
    const user = await requireModerator();
    const result = await moderateJob({ action, actor: user, jobId: parsedJobId.data });
    await invalidatePublicJobViews({
      slug: result.slug,
      seasonSlugs: [result.seasonSlug],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (
      message === "Unable to moderate this job" ||
      message === "You do not have permission to moderate jobs"
    ) {
      return {
        status: "error",
        message: "This job changed or you no longer have permission. Refresh and try again.",
      };
    }
    const reference = randomUUID();
    console.error("Unexpected moderation failure", { reference, action, error });
    return {
      status: "error",
      message: `Unable to moderate job. Reference: ${reference}`,
    };
  }

  revalidatePath("/moderation/jobs");
  return {
    status: "success",
    message: `Job ${
      action === "approve"
        ? "approved"
        : action === "reject"
          ? "rejected"
          : action === "archive"
            ? "archived"
            : action === "reopen"
              ? "reopened for review"
              : "republished"
    }.`,
  };
}

async function invalidatePublicJobViews({
  slug,
  seasonSlugs = [],
}: {
  slug?: string;
  seasonSlugs?: string[];
} = {}): Promise<void> {
  updateTag(publicJobsCacheTag);
  await invalidateVercelCdnTag(publicJobsCacheTag);
  revalidatePath("/");
  revalidatePath("/jobs");
  if (slug) revalidatePath(`/jobs/${slug}`);
  for (const seasonSlug of new Set(seasonSlugs.filter(Boolean))) {
    revalidatePath(`/seasons/${seasonSlug}`);
  }
}

function readJobSubmissionValues(formData: FormData): JobSubmissionValues {
  return {
    positionName: String(formData.get("positionName") ?? ""),
    university: String(formData.get("university") ?? ""),
    schoolDepartment: String(formData.get("schoolDepartment") ?? ""),
    url: String(formData.get("url") ?? ""),
    applicationUrl: String(formData.get("applicationUrl") ?? ""),
    applicationUrlSameAsOriginal: formData.get("applicationUrlSameAsOriginal") === "true",
    type: formData.getAll("type").map(String) as JobSubmissionValues["type"],
    tenureTrack: String(formData.get("tenureTrack") ?? "tenure_track") as JobSubmissionValues["tenureTrack"],
    deadline: String(formData.get("deadline") ?? ""),
    deadlineIsPriority: formData.get("deadlineIsPriority") === "true",
    postedOn: String(formData.get("postedOn") ?? ""),
    region: String(formData.get("region") ?? "North America") as JobSubmissionValues["region"],
    submitterAnonymous: formData.get("submitterAnonymous") === "true",
    keepPrivate: formData.get("keepPrivate") === "true",
  };
}

function readJobEditValues(formData: FormData): JobEditValues {
  return {
    seasonId: String(formData.get("seasonId") ?? ""),
    positionName: String(formData.get("positionName") ?? ""),
    university: String(formData.get("university") ?? ""),
    schoolDepartment: String(formData.get("schoolDepartment") ?? ""),
    url: String(formData.get("url") ?? ""),
    applicationUrl: String(formData.get("applicationUrl") ?? ""),
    applicationUrlSameAsOriginal: formData.get("applicationUrlSameAsOriginal") === "true",
    type: formData.getAll("type").map(String) as JobEditValues["type"],
    tenureTrack: String(formData.get("tenureTrack") ?? "tenure_track") as JobEditValues["tenureTrack"],
    deadline: String(formData.get("deadline") ?? ""),
    deadlineIsPriority: formData.get("deadlineIsPriority") === "true",
    postedOn: String(formData.get("postedOn") ?? ""),
    region: String(formData.get("region") ?? "North America") as JobEditValues["region"],
  };
}

function jobEditFieldErrors(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): JobEditFieldErrors {
  const errors: JobEditFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0] as keyof JobEditValues;
    if (field in initialJobEditFields && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

function jobSubmissionFieldErrors(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): JobSubmissionFieldErrors {
  const errors: JobSubmissionFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0] as keyof JobSubmissionValues;
    if (field in initialJobSubmissionFields && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  return errors;
}

const initialJobSubmissionFields: Record<keyof JobSubmissionValues, true> = {
  positionName: true,
  university: true,
  schoolDepartment: true,
  url: true,
  applicationUrl: true,
  applicationUrlSameAsOriginal: true,
  type: true,
  tenureTrack: true,
  deadline: true,
  deadlineIsPriority: true,
  postedOn: true,
  region: true,
  submitterAnonymous: true,
  keepPrivate: true,
};

const initialJobEditFields: Record<keyof JobEditValues, true> = {
  seasonId: true,
  positionName: true,
  university: true,
  schoolDepartment: true,
  url: true,
  applicationUrl: true,
  applicationUrlSameAsOriginal: true,
  type: true,
  tenureTrack: true,
  deadline: true,
  deadlineIsPriority: true,
  postedOn: true,
  region: true,
};

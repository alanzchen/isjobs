"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";

import type { ModerationActionState } from "@/lib/action-states";
import { getCurrentUser, requireModerator, requireUser } from "@/lib/auth";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  insertApplication,
  insertJobSubmission,
  moderateJob,
} from "@/lib/db/queries";
import { jobSubmissionSchema, uuidSchema } from "@/lib/domain";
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
  const [currentSeason, university] = await Promise.all([
    getCurrentSeason(),
    findUniversityByNameOrAlias(String(formData.get("university") ?? "")),
  ]);
  const values = readJobSubmissionValues(formData);
  const { keepPrivate, ...submissionValues } = values;
  const input = {
    seasonId: currentSeason?.id ?? "",
    universityId: university?.id ?? "",
    ...submissionValues,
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
        input: parsed.data,
      });
      const savedApplication = await insertApplication(application);
      revalidatePath("/dashboard/tracker");
      destination = `/dashboard/tracker/${savedApplication.id}`;
    } else {
      const result = await createJobSubmission({
        actor: user ? { id: user.id, role: user.role } : undefined,
        existingJobs: [],
        input: parsed.data,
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

async function runModerationAction(
  action: "approve" | "archive" | "reject",
  formData: FormData,
): Promise<ModerationActionState> {
  const parsedJobId = uuidSchema.safeParse(String(formData.get("jobId") ?? ""));
  if (!parsedJobId.success) {
    return { status: "error", message: "This moderation request is invalid. Refresh and try again." };
  }

  try {
    const user = await requireModerator();
    await moderateJob({ action, actor: user, jobId: parsedJobId.data });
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

  if (action !== "reject") {
    updateTag(publicJobsCacheTag);
    await invalidateVercelCdnTag(publicJobsCacheTag);
    revalidatePath("/");
    revalidatePath("/jobs");
  }
  revalidatePath("/moderation/jobs");
  return {
    status: "success",
    message: `Job ${action === "approve" ? "approved" : action === "reject" ? "rejected" : "archived"}.`,
  };
}

function readJobSubmissionValues(formData: FormData): JobSubmissionValues {
  return {
    positionName: String(formData.get("positionName") ?? ""),
    university: String(formData.get("university") ?? ""),
    schoolDepartment: String(formData.get("schoolDepartment") ?? ""),
    url: String(formData.get("url") ?? ""),
    type: formData.getAll("type").map(String) as JobSubmissionValues["type"],
    tenureTrack: String(formData.get("tenureTrack") ?? "tenure_track") as JobSubmissionValues["tenureTrack"],
    deadline: String(formData.get("deadline") ?? ""),
    postedOn: String(formData.get("postedOn") ?? ""),
    region: String(formData.get("region") ?? "North America") as JobSubmissionValues["region"],
    submitterAnonymous: formData.get("submitterAnonymous") === "true",
    keepPrivate: formData.get("keepPrivate") === "true",
  };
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
  type: true,
  tenureTrack: true,
  deadline: true,
  postedOn: true,
  region: true,
  submitterAnonymous: true,
  keepPrivate: true,
};

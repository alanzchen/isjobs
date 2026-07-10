"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireModerator, requireUser } from "@/lib/auth";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getExistingJobIdentities,
  insertApplication,
  insertJobSubmission,
  moderateJob,
} from "@/lib/db/queries";
import { jobSubmissionSchema } from "@/lib/domain";
import type {
  JobSubmissionActionState,
  JobSubmissionFieldErrors,
  JobSubmissionValues,
} from "@/lib/job-submission-state";
import { createJobSubmission, createPrivateJobApplicationDraft } from "@/lib/workflows";

export async function submitJobAction(
  _previousState: JobSubmissionActionState,
  formData: FormData,
): Promise<JobSubmissionActionState> {
  const user = await requireUser();
  const [currentSeason, university] = await Promise.all([
    getCurrentSeason(),
    findUniversityByNameOrAlias(String(formData.get("university") ?? "")),
  ]);
  const values = readJobSubmissionValues(formData);
  const input = {
    seasonId: currentSeason?.id ?? "",
    universityId: university?.id ?? "",
    ...values,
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

  let destination: string;
  try {
    if (values.keepPrivate) {
      const application = createPrivateJobApplicationDraft({
        actor: { id: user.id, role: user.role },
        input: parsed.data,
      });
      const savedApplication = await insertApplication(application);
      revalidatePath("/dashboard/tracker");
      destination = `/dashboard/tracker/${savedApplication.id}`;
    } else {
      const result = await createJobSubmission({
        actor: { id: user.id, role: user.role },
        existingJobs: await getExistingJobIdentities(),
        input: parsed.data,
      });
      await insertJobSubmission(result);
      revalidatePath("/");
      revalidatePath("/jobs");
      if (currentSeason) {
        revalidatePath(`/seasons/${currentSeason.slug}`);
      }
      destination = result.status === "published" ? `/jobs/${result.slug}` : "/dashboard/submissions";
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

export async function approveJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await moderateJob({ action: "approve", actor: user, jobId: String(formData.get("jobId") ?? "") });
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/moderation/jobs");
}

export async function rejectJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await moderateJob({ action: "reject", actor: user, jobId: String(formData.get("jobId") ?? "") });
  revalidatePath("/moderation/jobs");
}

export async function archiveJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await moderateJob({ action: "archive", actor: user, jobId: String(formData.get("jobId") ?? "") });
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/moderation/jobs");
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
  region: true,
  submitterAnonymous: true,
  keepPrivate: true,
};

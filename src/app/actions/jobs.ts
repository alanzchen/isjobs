"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireModerator, requireUser } from "@/lib/auth";
import {
  approveJob,
  archiveJob,
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getExistingJobIdentities,
  insertApplication,
  insertJobSubmission,
  rejectJob,
} from "@/lib/db/queries";
import { createJobSubmission, createPrivateJobApplicationDraft } from "@/lib/workflows";

export async function submitJobAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const [currentSeason, university] = await Promise.all([
    getCurrentSeason(),
    findUniversityByNameOrAlias(String(formData.get("university") ?? "")),
  ]);
  const input = {
    seasonId: currentSeason?.id ?? "",
    universityId: university?.id ?? "",
    positionName: String(formData.get("positionName") ?? ""),
    university: university?.name ?? String(formData.get("university") ?? ""),
    schoolDepartment: String(formData.get("schoolDepartment") ?? ""),
    url: String(formData.get("url") ?? ""),
    type: formData.getAll("type").map(String),
    tenureTrack: String(formData.get("tenureTrack") ?? ""),
    deadline: String(formData.get("deadline") ?? ""),
    region: university?.region ?? String(formData.get("region") ?? ""),
    submitterAnonymous: formData.get("submitterAnonymous") === "true",
  };

  if (formData.get("keepPrivate") === "true") {
    const application = createPrivateJobApplicationDraft({
      actor: { id: user.id, role: user.role },
      input,
    });
    const savedApplication = await insertApplication(application);
    revalidatePath("/dashboard/tracker");
    redirect(`/dashboard/tracker/${savedApplication.id}`);
  }

  const result = await createJobSubmission({
    actor: { id: user.id, role: user.role },
    existingJobs: await getExistingJobIdentities(),
    input,
  });
  await insertJobSubmission(result);
  revalidatePath("/");
  revalidatePath("/jobs");
  if (currentSeason) {
    revalidatePath(`/seasons/${currentSeason.slug}`);
  }
  redirect(result.status === "published" ? `/jobs/${result.slug}` : "/dashboard/submissions");
}

export async function approveJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await approveJob(String(formData.get("jobId") ?? ""), user.id);
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/moderation/jobs");
}

export async function rejectJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await rejectJob(String(formData.get("jobId") ?? ""), user.id);
  revalidatePath("/moderation/jobs");
}

export async function archiveJobAction(formData: FormData): Promise<void> {
  const user = await requireModerator();
  await archiveJob(String(formData.get("jobId") ?? ""), user.id);
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/moderation/jobs");
}

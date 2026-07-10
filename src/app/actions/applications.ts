"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import {
  ensureApplicationForPublicJob,
  insertApplication,
  moveApplicationStatus,
  updateApplicationStatus,
} from "@/lib/db/queries";
import { applicationStatuses } from "@/lib/domain";
import { createApplicationDraft, createPublicJobApplicationDraft } from "@/lib/workflows";

export type MoveApplicationStatusResult =
  | { ok: true }
  | { ok: false; message: string };

export async function createApplicationAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const application = createApplicationDraft({
    actor: { id: user.id, role: user.role },
    input: {
      jobId: emptyToUndefined(String(formData.get("jobId") ?? "")),
      externalTitle: String(formData.get("externalTitle") ?? ""),
      externalOrganization: String(formData.get("externalOrganization") ?? ""),
      externalUrl: String(formData.get("externalUrl") ?? ""),
      status: String(formData.get("status") ?? "saved"),
      priority: String(formData.get("priority") ?? "medium"),
      deadline: String(formData.get("deadline") ?? ""),
      notes: String(formData.get("notes") ?? ""),
    },
  });
  await insertApplication(application);
  revalidatePath("/dashboard/tracker");
  redirect("/dashboard/tracker");
}

export async function trackPublicJobAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const application = createPublicJobApplicationDraft({
    actor: { id: user.id, role: user.role },
    jobId: String(formData.get("jobId") ?? ""),
  });
  const savedApplication = await ensureApplicationForPublicJob(application);
  revalidatePath("/dashboard/tracker");
  redirect(`/dashboard/tracker/${savedApplication.id}`);
}

export async function updateApplicationStatusAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const requestedStatus = String(formData.get("status") ?? "");
  if (!applicationStatuses.includes(requestedStatus as never)) {
    throw new Error("Invalid application status");
  }
  const applicationId = String(formData.get("applicationId") ?? "");
  await updateApplicationStatus({
    applicationId,
    userId: user.id,
    requestedStatus: requestedStatus as (typeof applicationStatuses)[number],
    note: String(formData.get("note") ?? ""),
  });
  revalidatePath(`/dashboard/tracker/${applicationId}`);
  revalidatePath("/dashboard/tracker");
  redirect(`/dashboard/tracker/${applicationId}`);
}

export async function moveApplicationStatusAction(
  applicationId: string,
  requestedStatus: (typeof applicationStatuses)[number],
): Promise<MoveApplicationStatusResult> {
  const user = await requireUser();
  if (!applicationStatuses.includes(requestedStatus)) {
    return { ok: false, message: "Invalid application status" };
  }

  try {
    await moveApplicationStatus({
      applicationId,
      userId: user.id,
      requestedStatus,
    });
    revalidatePath(`/dashboard/tracker/${applicationId}`);
    revalidatePath("/dashboard/tracker");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: publicApplicationMutationError(error),
    };
  }
}

function publicApplicationMutationError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (
    message === "Application not found" ||
    message === "Application changed before this update completed" ||
    message.startsWith("Cannot move an application")
  ) {
    return message;
  }

  const correlationId = randomUUID();
  console.error("Unexpected application status mutation failure", { correlationId, error });
  return `Unable to move application status. Reference: ${correlationId}`;
}

function emptyToUndefined(value: string): string | undefined {
  return value.trim() ? value : undefined;
}

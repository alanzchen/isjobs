"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { ApplicationStatusActionState } from "@/lib/action-states";
import { requireUser } from "@/lib/auth";
import {
  ensureApplicationForPublicJob,
  moveApplicationStatus,
  updateTrackerTitlePreferenceForUser,
  updateApplicationStatus,
} from "@/lib/db/queries";
import {
  applicationStatuses,
  trackerTitlePreferences,
  uuidSchema,
} from "@/lib/domain";
import { createPublicJobApplicationDraft } from "@/lib/workflows";

export type MoveApplicationStatusResult =
  | { ok: true }
  | { ok: false; message: string };

export type UpdateTrackerTitlePreferenceResult =
  | { ok: true }
  | { ok: false; message: string };

export type TrackPublicJobFromListingResult = {
  applicationId: string;
  seasonSlug: string;
};

const applicationStatusUpdateSchema = z.object({
  applicationId: uuidSchema,
  status: z.enum(applicationStatuses),
  observedStatus: z.enum(applicationStatuses),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  note: z.string().trim().max(5000),
});

export async function trackPublicJobAction(formData: FormData): Promise<void> {
  const savedApplication = await trackPublicJob(formData);
  revalidatePath("/dashboard/tracker");
  redirect(
    `/dashboard/tracker/${savedApplication.id}?season=${encodeURIComponent(savedApplication.seasonSlug)}`,
  );
}

export async function trackPublicJobFromListingAction(
  formData: FormData,
): Promise<TrackPublicJobFromListingResult> {
  const savedApplication = await trackPublicJob(formData);
  revalidatePath("/dashboard/tracker");
  return {
    applicationId: savedApplication.id,
    seasonSlug: savedApplication.seasonSlug,
  };
}

export async function updateApplicationStatusAction(
  _previousState: ApplicationStatusActionState,
  formData: FormData,
): Promise<ApplicationStatusActionState> {
  const parsed = applicationStatusUpdateSchema.safeParse({
    applicationId: String(formData.get("applicationId") ?? ""),
    status: String(formData.get("status") ?? ""),
    observedStatus: String(formData.get("observedStatus") ?? ""),
    expectedUpdatedAt: String(formData.get("expectedUpdatedAt") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the application status and note, then try again.",
    };
  }

  try {
    const user = await requireUser();
    await updateApplicationStatus({
      applicationId: parsed.data.applicationId,
      userId: user.id,
      ...(parsed.data.status !== parsed.data.observedStatus
        ? { requestedStatus: parsed.data.status }
        : {}),
      expectedUpdatedAt: parsed.data.expectedUpdatedAt,
      note: parsed.data.note,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (
      message === "Application not found" ||
      message === "Application changed before this update completed"
    ) {
      return { status: "error", message };
    }
    if (message === "You must sign in to continue") {
      return { status: "error", message: "Your session expired. Sign in and try again." };
    }
    const reference = randomUUID();
    console.error("Unexpected application update failure", { reference, error });
    return {
      status: "error",
      message: `Unable to update application. Reference: ${reference}`,
    };
  }

  revalidatePath(`/dashboard/tracker/${parsed.data.applicationId}`);
  revalidatePath("/dashboard/tracker");
  return { status: "success", message: "Application updated." };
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

export async function updateTrackerTitlePreferenceAction(
  requestedPreference: string,
): Promise<UpdateTrackerTitlePreferenceResult> {
  try {
    const user = await requireUser();
    const preference = trackerTitlePreferences.find(
      (candidate) => candidate === requestedPreference,
    );
    if (!preference) {
      return { ok: false, message: "Invalid tracker title preference" };
    }

    await updateTrackerTitlePreferenceForUser(user.id, preference);
    revalidatePath("/dashboard/tracker");
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === "You must sign in to continue") {
      return { ok: false, message: "Your session expired. Sign in and try again." };
    }

    const correlationId = randomUUID();
    console.error("Unexpected tracker title preference update failure", {
      correlationId,
      error,
    });
    return {
      ok: false,
      message: `Unable to save title preference. Reference: ${correlationId}`,
    };
  }
}

async function trackPublicJob(formData: FormData) {
  const user = await requireUser();
  const application = createPublicJobApplicationDraft({
    actor: { id: user.id, role: user.role },
    jobId: String(formData.get("jobId") ?? ""),
  });
  return ensureApplicationForPublicJob(application);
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

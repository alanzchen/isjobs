import { ZodError } from "zod";

import { ApiError, notFoundError, validationApiError } from "@/lib/api-errors";
import {
  deleteApplicationForUser,
  ensureApplicationForPublicJob,
  getApplicationForUser,
  insertApplication,
  insertApplicationEventForUser,
  listApplicationEvents,
  listApplicationsForUser,
  updateApplicationForUser,
} from "@/lib/db/queries";
import type { ApplicationEventRecord, ApplicationRecord, PublicUser } from "@/lib/db/types";
import {
  trackerApplicationPatchSchema,
  trackerApplicationCreateSchema,
  trackerEventSchema,
  type TrackerApplicationPatch,
  type TrackerEventInput,
} from "@/lib/domain";
import { createApplicationDraft } from "@/lib/workflows";

export async function listTrackerApplications(userId: string): Promise<ApplicationRecord[]> {
  return listApplicationsForUser(userId);
}

export async function getTrackerApplication(
  userId: string,
  applicationId: string,
): Promise<ApplicationRecord> {
  const application = await getApplicationForUser(applicationId, userId);
  if (!application) {
    throw notFoundError("Application");
  }
  return application;
}

export async function createTrackerApplication(
  actor: PublicUser,
  input: unknown,
): Promise<ApplicationRecord> {
  try {
    const parsed = trackerApplicationCreateSchema.parse(input);
    const draft = createApplicationDraft({ actor: { id: actor.id, role: actor.role }, input: parsed });
    const saved = draft.jobId
      ? await ensureApplicationForPublicJob(draft, { rejectExisting: true })
      : await insertApplication(draft);
    return (await getApplicationForUser(saved.id, actor.id)) ?? saved;
  } catch (error) {
    if (error instanceof ZodError) {
      throw validationApiError(error);
    }
    if (error instanceof Error) {
      if (error.message === "Public job not found") {
        throw notFoundError("Public job");
      }
      if (error.message === "Track either a public job or an external opportunity title") {
        throw new ApiError(422, "validation_error", error.message);
      }
      if (error.message === "Application already tracked") {
        throw new ApiError(409, "already_tracked", "This public job is already in your tracker.");
      }
    }
    throw error;
  }
}

export async function updateTrackerApplication(
  actor: PublicUser,
  applicationId: string,
  input: unknown,
): Promise<ApplicationRecord> {
  const parsed = trackerApplicationPatchSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }

  const existing = await getApplicationForUser(applicationId, actor.id);
  if (!existing) {
    throw notFoundError("Application");
  }
  validateApplicationPatch(existing, parsed.data);
  const updated = await updateApplicationForUser({
    applicationId,
    userId: actor.id,
    patch: parsed.data,
  });
  if (!updated) {
    throw notFoundError("Application");
  }
  return (await getApplicationForUser(applicationId, actor.id)) ?? updated;
}

export async function deleteTrackerApplication(
  actor: PublicUser,
  applicationId: string,
): Promise<ApplicationRecord> {
  const deleted = await deleteApplicationForUser(applicationId, actor.id);
  if (!deleted) {
    throw notFoundError("Application");
  }
  return deleted;
}

export async function listTrackerEvents(
  userId: string,
  applicationId: string,
): Promise<ApplicationEventRecord[]> {
  await getTrackerApplication(userId, applicationId);
  return listApplicationEvents(applicationId, userId);
}

export async function createTrackerEvent(
  actor: PublicUser,
  applicationId: string,
  input: unknown,
): Promise<ApplicationEventRecord> {
  const parsed = trackerEventSchema.safeParse(input);
  if (!parsed.success) {
    throw validationApiError(parsed.error);
  }
  const event = await insertApplicationEventForUser({
    applicationId,
    userId: actor.id,
    event: parsed.data,
  });
  if (!event) {
    throw notFoundError("Application");
  }
  return event;
}

function validateApplicationPatch(
  existing: ApplicationRecord,
  patch: TrackerApplicationPatch,
): void {
  if (
    existing.jobId &&
    (patch.externalTitle !== undefined ||
      patch.externalOrganization !== undefined ||
      patch.externalUrl !== undefined)
  ) {
    throw new ApiError(
      422,
      "validation_error",
      "Public-job title, organization, and URL are managed by the public job record.",
    );
  }
  if (!existing.jobId && patch.externalTitle !== undefined && !patch.externalTitle.trim()) {
    throw new ApiError(422, "validation_error", "External opportunity title cannot be empty.");
  }
}

export type { TrackerApplicationPatch, TrackerEventInput };

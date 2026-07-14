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
import {
  getJobPermalink,
  getTrackerApplicationPermalink,
} from "@/lib/resource-links";
import { createApplicationDraft } from "@/lib/workflows";

export type TrackerApplicationRecord = ApplicationRecord & {
  permalink: string;
  jobPermalink: string | null;
};

export type TrackerApplicationEventRecord = ApplicationEventRecord & {
  applicationPermalink: string;
};

export async function listTrackerApplications(userId: string): Promise<TrackerApplicationRecord[]> {
  const applications = await listApplicationsForUser(userId);
  return applications.map(decorateTrackerApplication);
}

export async function getTrackerApplication(
  userId: string,
  applicationId: string,
): Promise<TrackerApplicationRecord> {
  const application = await getApplicationForUser(applicationId, userId);
  if (!application) {
    throw notFoundError("Application");
  }
  return decorateTrackerApplication(application);
}

export async function createTrackerApplication(
  actor: PublicUser,
  input: unknown,
): Promise<TrackerApplicationRecord> {
  try {
    const parsed = trackerApplicationCreateSchema.parse(input);
    const draft = createApplicationDraft({ actor: { id: actor.id, role: actor.role }, input: parsed });
    const saved = draft.jobId
      ? await ensureApplicationForPublicJob(draft, { rejectExisting: true })
      : await insertApplication(draft);
    return decorateTrackerApplication((await getApplicationForUser(saved.id, actor.id)) ?? saved);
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
): Promise<TrackerApplicationRecord> {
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
  return decorateTrackerApplication(
    (await getApplicationForUser(applicationId, actor.id)) ?? updated,
  );
}

export async function deleteTrackerApplication(
  actor: PublicUser,
  applicationId: string,
): Promise<TrackerApplicationRecord> {
  const deleted = await deleteApplicationForUser(applicationId, actor.id);
  if (!deleted) {
    throw notFoundError("Application");
  }
  return decorateTrackerApplication(deleted);
}

export async function listTrackerEvents(
  userId: string,
  applicationId: string,
): Promise<TrackerApplicationEventRecord[]> {
  await getTrackerApplication(userId, applicationId);
  const events = await listApplicationEvents(applicationId, userId);
  return events.map(decorateTrackerEvent);
}

export async function createTrackerEvent(
  actor: PublicUser,
  applicationId: string,
  input: unknown,
): Promise<TrackerApplicationEventRecord> {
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
  return decorateTrackerEvent(event);
}

function decorateTrackerApplication(application: ApplicationRecord): TrackerApplicationRecord {
  return {
    ...application,
    permalink: getTrackerApplicationPermalink(application.id),
    jobPermalink:
      application.job?.status === "published"
        ? getJobPermalink(application.job.slug)
        : null,
  };
}

function decorateTrackerEvent(event: ApplicationEventRecord): TrackerApplicationEventRecord {
  return {
    ...event,
    applicationPermalink: getTrackerApplicationPermalink(event.applicationId),
  };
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

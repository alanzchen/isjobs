import { ZodError } from "zod";

import { ApiError, notFoundError, validationApiError } from "@/lib/api-errors";
import {
  deleteApplicationForUser,
  ensureApplicationForPublicJob,
  getApplicationForUser,
  getCurrentSeason,
  getSeasonBySlug,
  insertApplication,
  insertApplicationEventForUser,
  listOwnedApplicationEvents,
  listApplicationsForUser,
  updateApplicationForUser,
  type ApplicationEventListOptions,
  type ApplicationListOptions,
} from "@/lib/db/queries";
import type { ApplicationEventRecord, ApplicationRecord, PublicUser } from "@/lib/db/types";
import {
  trackerApplicationPatchSchema,
  trackerApplicationCreateSchema,
  trackerEventSchema,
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

export async function listTrackerApplications(
  userId: string,
  options: ApplicationListOptions = {},
): Promise<TrackerApplicationRecord[]> {
  const applications = await listApplicationsForUser(userId, options);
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
    const { seasonSlug, ...applicationInput } = parsed;
    const season = parsed.jobId
      ? undefined
      : seasonSlug
        ? await getSeasonBySlug(seasonSlug)
        : await getCurrentSeason();
    if (!parsed.jobId && !season) {
      throw new ApiError(
        422,
        "validation_error",
        seasonSlug
          ? "The requested tracker season is unavailable."
          : "No current tracker season is available.",
      );
    }
    const draft = createApplicationDraft({
      actor: { id: actor.id, role: actor.role },
      input: season
        ? { ...applicationInput, seasonId: season.id }
        : applicationInput,
    });
    const saved = draft.jobId
      ? await ensureApplicationForPublicJob(draft, { rejectExisting: true })
      : await insertApplication(draft);
    const complete = saved.jobId
      ? (await getApplicationForUser(saved.id, actor.id)) ?? saved
      : saved;
    return decorateTrackerApplication(complete);
  } catch (error) {
    if (error instanceof ZodError) {
      throw validationApiError(error);
    }
    if (error instanceof Error) {
      if (error.message === "Public job not found") {
        throw notFoundError("Public job");
      }
      if (error.message === "Public job has no season") {
        throw new ApiError(
          422,
          "validation_error",
          "The public job is not assigned to a tracker season.",
        );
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

  let updated: ApplicationRecord | undefined;
  try {
    updated = await updateApplicationForUser({
      applicationId,
      userId: actor.id,
      patch: parsed.data,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message ===
        "Public-job title, organization, and URL are managed by the public job record." ||
        error.message === "External opportunity title cannot be empty.")
    ) {
      throw new ApiError(422, "validation_error", error.message);
    }
    throw error;
  }
  if (!updated) {
    throw notFoundError("Application");
  }
  return decorateTrackerApplication(updated);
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
  options: ApplicationEventListOptions = {},
): Promise<TrackerApplicationEventRecord[]> {
  const events = await listOwnedApplicationEvents(applicationId, userId, options);
  if (!events) {
    throw notFoundError("Application");
  }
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

export type { TrackerApplicationPatch } from "@/lib/domain";
export type { TrackerEventInput };

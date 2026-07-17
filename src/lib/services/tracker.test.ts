import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApplicationEventRecord, ApplicationRecord } from "@/lib/db/types";

const queries = vi.hoisted(() => ({
  deleteApplicationForUser: vi.fn(),
  ensureApplicationForPublicJob: vi.fn(),
  getApplicationForUser: vi.fn(),
  getCurrentSeason: vi.fn(),
  getSeasonBySlug: vi.fn(),
  insertApplication: vi.fn(),
  insertApplicationEventForUser: vi.fn(),
  listOwnedApplicationEvents: vi.fn(),
  listApplicationsForUser: vi.fn(),
  updateApplicationForUser: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => queries);

import {
  createTrackerApplication,
  listTrackerApplications,
  listTrackerEvents,
  updateTrackerApplication,
} from "@/lib/services/tracker";

const actor = {
  id: "550e8400-e29b-41d4-a716-446655440001",
  name: "Tracker User",
  role: "member" as const,
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};
const jobId = "550e8400-e29b-41d4-a716-446655440002";

describe("tracker service creation boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://isjobs.example");
    queries.getCurrentSeason.mockResolvedValue(makeSeason());
    queries.getSeasonBySlug.mockResolvedValue(makeSeason());
    queries.insertApplication.mockResolvedValue(makeApplication());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects mixed public-job and external-opportunity fields before querying", async () => {
    await expect(
      createTrackerApplication(actor, { jobId, externalTitle: "Private title" }),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(queries.ensureApplicationForPublicJob).not.toHaveBeenCalled();
  });

  it("returns a conflict instead of disclosing an existing private tracker record", async () => {
    queries.ensureApplicationForPublicJob.mockRejectedValueOnce(
      new Error("Application already tracked"),
    );

    await expect(createTrackerApplication(actor, { jobId })).rejects.toMatchObject({
      status: 409,
      code: "already_tracked",
    });
    expect(queries.ensureApplicationForPublicJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId, userId: actor.id }),
      { rejectExisting: true },
    );
    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
  });

  it("returns a deliberate validation error when a public job has no tracker season", async () => {
    queries.ensureApplicationForPublicJob.mockRejectedValueOnce(
      new Error("Public job has no season"),
    );

    await expect(createTrackerApplication(actor, { jobId })).rejects.toMatchObject({
      status: 422,
      code: "validation_error",
      message: "The public job is not assigned to a tracker season.",
    });
    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
  });

  it("resolves an external application's explicit season slug to an internal identifier", async () => {
    await createTrackerApplication(actor, {
      externalTitle: "External role",
      seasonSlug: "2025",
    });

    expect(queries.getSeasonBySlug).toHaveBeenCalledWith("2025");
    expect(queries.getCurrentSeason).not.toHaveBeenCalled();
    expect(queries.insertApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: actor.id,
        externalTitle: "External role",
        seasonId: "550e8400-e29b-41d4-a716-446655440005",
      }),
    );
  });

  it("assigns an external application to the current season when omitted", async () => {
    await createTrackerApplication(actor, { externalTitle: "External role" });

    expect(queries.getCurrentSeason).toHaveBeenCalledOnce();
    expect(queries.getSeasonBySlug).not.toHaveBeenCalled();
    expect(queries.insertApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        seasonId: "550e8400-e29b-41d4-a716-446655440005",
      }),
    );
  });

  it.each([
    ["requested", "2025"],
    ["current", undefined],
  ] as const)("rejects an external application when its %s season is unavailable", async (_kind, seasonSlug) => {
    if (seasonSlug) {
      queries.getSeasonBySlug.mockResolvedValueOnce(undefined);
    } else {
      queries.getCurrentSeason.mockResolvedValueOnce(undefined);
    }

    await expect(
      createTrackerApplication(actor, {
        externalTitle: "External role",
        ...(seasonSlug ? { seasonSlug } : {}),
      }),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(queries.insertApplication).not.toHaveBeenCalled();
  });

  it("keeps a public job's season repository-derived", async () => {
    queries.ensureApplicationForPublicJob.mockResolvedValueOnce(makeApplication({ jobId }));
    queries.getApplicationForUser.mockResolvedValueOnce(makeApplication({ jobId }));

    await createTrackerApplication(actor, { jobId });

    expect(queries.getCurrentSeason).not.toHaveBeenCalled();
    expect(queries.getSeasonBySlug).not.toHaveBeenCalled();
    expect(queries.ensureApplicationForPublicJob).toHaveBeenCalledWith(
      expect.not.objectContaining({ seasonId: expect.anything() }),
      { rejectExisting: true },
    );
  });

  it("decorates owner-scoped applications with private and public-job permalinks", async () => {
    queries.listApplicationsForUser.mockResolvedValueOnce([
      makeApplication({
        id: "application/id with spaces",
        jobId,
        job: {
          slug: "faculty role/2026",
          positionName: "Assistant Professor",
          university: "Example University",
          region: "North America",
          status: "published",
        },
      }),
      makeApplication({ id: "external-application", jobId: null, job: null }),
    ]);

    const applications = await listTrackerApplications(actor.id);

    expect(queries.listApplicationsForUser).toHaveBeenCalledWith(actor.id, {});
    expect(applications[0]).toMatchObject({
      permalink: "https://isjobs.example/dashboard/tracker/application%2Fid%20with%20spaces",
      jobPermalink: "https://isjobs.example/jobs/faculty%20role%2F2026",
    });
    expect(applications[1]).toMatchObject({
      permalink: "https://isjobs.example/dashboard/tracker/external-application",
      jobPermalink: null,
    });
  });

  it.each(["archived", "rejected"] as const)(
    "keeps linked-job context but omits a dead public link when the job is %s",
    async (status) => {
      const application = makeApplication({
        jobId,
        job: {
          slug: "faculty-role-2026",
          positionName: "Assistant Professor",
          university: "Example University",
          region: "North America",
          status,
        },
      });
      queries.listApplicationsForUser.mockResolvedValueOnce([application]);

      const [result] = await listTrackerApplications(actor.id);

      expect(result.job).toEqual(application.job);
      expect(result.jobPermalink).toBeNull();
      expect(result.permalink).toBe(
        `https://isjobs.example/dashboard/tracker/${application.id}`,
      );
    },
  );

  it("adds the owner-scoped application link to tracker events", async () => {
    const application = makeApplication({ id: "application/id" });
    const event = makeEvent({ applicationId: application.id });
    queries.listOwnedApplicationEvents.mockResolvedValueOnce([event]);

    const [result] = await listTrackerEvents(actor.id, application.id);

    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
    expect(queries.listOwnedApplicationEvents).toHaveBeenCalledWith(
      application.id,
      actor.id,
      {},
    );
    expect(result).toEqual({
      ...event,
      applicationPermalink: "https://isjobs.example/dashboard/tracker/application%2Fid",
    });
  });

  it("passes status and pagination filters through to the repository", async () => {
    queries.listApplicationsForUser.mockResolvedValueOnce([]);

    await listTrackerApplications(actor.id, {
      statuses: ["interview", "campus_visit"],
      limit: 25,
      offset: 50,
    });

    expect(queries.listApplicationsForUser).toHaveBeenCalledWith(actor.id, {
      statuses: ["interview", "campus_visit"],
      limit: 25,
      offset: 50,
    });
  });

  it("returns the repository's complete updated record without redundant reads", async () => {
    const updated = makeApplication({ priority: "high", notes: "Updated" });
    queries.updateApplicationForUser.mockResolvedValueOnce(updated);

    await expect(
      updateTrackerApplication(actor, updated.id, { priority: "high", notes: "Updated" }),
    ).resolves.toMatchObject({ priority: "high", notes: "Updated" });

    expect(queries.updateApplicationForUser).toHaveBeenCalledOnce();
    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
  });

  it("preserves tracker patch validation errors from the locked repository read", async () => {
    queries.updateApplicationForUser.mockRejectedValueOnce(
      new Error("Public-job title, organization, and URL are managed by the public job record."),
    );

    await expect(
      updateTrackerApplication(actor, jobId, { externalTitle: "Private title" }),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
  });

  it("returns not found when the owner-scoped event query finds no application", async () => {
    queries.listOwnedApplicationEvents.mockResolvedValueOnce(undefined);

    await expect(listTrackerEvents(actor.id, "missing")).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
  });
});

function makeApplication(overrides: Partial<ApplicationRecord> = {}): ApplicationRecord {
  return {
    id: "550e8400-e29b-41d4-a716-446655440003",
    userId: actor.id,
    jobId: null,
    externalTitle: "External role",
    externalOrganization: "Example Organization",
    externalUrl: "https://example.org/role",
    status: "saved",
    priority: "medium",
    deadline: "",
    notes: "",
    seasonSlug: "2026",
    seasonName: "2026-27 Job Market",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeSeason() {
  return {
    id: "550e8400-e29b-41d4-a716-446655440005",
    slug: "2026",
    name: "2026-27 Job Market",
    startsOn: "2026-06-01",
    endsOn: "2027-05-31",
    description: "",
    archiveNote: "",
    maintainers: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
}

function makeEvent(overrides: Partial<ApplicationEventRecord> = {}): ApplicationEventRecord {
  return {
    id: "550e8400-e29b-41d4-a716-446655440004",
    applicationId: "550e8400-e29b-41d4-a716-446655440003",
    userId: actor.id,
    eventType: "note",
    body: "Interview scheduled",
    occurredAt: "2026-07-02T00:00:00.000Z",
    ...overrides,
  };
}

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobRecord } from "@/lib/db/types";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";
import { scheduleJobSnapshot } from "@/lib/services/wayback";

const mocks = vi.hoisted(() => ({
  findUniversityByNameOrAlias: vi.fn(),
  getCurrentSeason: vi.fn(),
  getJobById: vi.fn(),
  getPublishedJobBySlug: vi.fn(),
  getSeasonBySlug: vi.fn(),
  getUniversityById: vi.fn(),
  insertJobSubmission: vi.fn(),
  listPublishedJobs: vi.fn(),
  listSeasons: vi.fn(),
  unpublishJobByActor: vi.fn(),
  updateJobByModerator: vi.fn(),
}));

vi.mock("@/lib/services/wayback", () => ({ scheduleJobSnapshot: vi.fn() }));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
}));

vi.mock("@/lib/db/queries", () => ({
  findUniversityByNameOrAlias: mocks.findUniversityByNameOrAlias,
  getCurrentSeason: mocks.getCurrentSeason,
  getJobById: mocks.getJobById,
  getPublishedJobBySlug: mocks.getPublishedJobBySlug,
  getSeasonBySlug: mocks.getSeasonBySlug,
  getUniversityById: mocks.getUniversityById,
  insertJobSubmission: mocks.insertJobSubmission,
  listPublishedJobs: mocks.listPublishedJobs,
  listSeasons: mocks.listSeasons,
  unpublishJobByActor: mocks.unpublishJobByActor,
  updateJobByModerator: mocks.updateJobByModerator,
}));

import {
  getApiJobBySlug,
  listApiJobs,
  submitJobForActor,
  unpublishJobForActor,
  updateJobForActor,
} from "@/lib/services/jobs";

describe("job read service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns a published job with canonical resource links", async () => {
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());

    await expect(getApiJobBySlug("assistant-professor-job-1")).resolves.toMatchObject({
      id: "job_1",
      status: "published",
      postedOn: "2026-04-15",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      editHistory: [expect.objectContaining({ kind: "published" })],
    });
    expect(mocks.getPublishedJobBySlug).toHaveBeenCalledWith("assistant-professor-job-1");
  });

  it("searches published jobs while preserving source URLs and adding site links", async () => {
    mocks.listPublishedJobs.mockResolvedValue([makeJob()]);

    const [job] = await listApiJobs({
      q: "assistant",
      researchClassifications: ["r1", "r2"],
      limit: 1,
    });

    expect(mocks.listPublishedJobs).toHaveBeenCalledWith({
      q: "assistant",
      researchClassifications: ["r1", "r2"],
      limit: 1,
    });
    expect(job).toMatchObject({
      url: "https://example.edu/jobs/1",
      applicationUrl: "https://apply.example.edu/jobs/1",
      postedOn: "2026-04-15",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      status: "published",
    });
  });

  it("rejects invalid Carnegie research filters before querying jobs", async () => {
    await expect(listApiJobs({
      researchClassifications: ["teaching"],
    })).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(mocks.listPublishedJobs).not.toHaveBeenCalled();
  });

  it("publishes authenticated API and MCP submissions immediately", async () => {
    const publishedJob = makeDatabaseJob({ status: "published" });
    mocks.getCurrentSeason.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440100",
      slug: "2026",
      name: "2026 Job Market",
      startsOn: "2026-07-01",
      endsOn: "2027-06-30",
      description: "",
      archiveNote: "",
      maintainers: [],
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    mocks.findUniversityByNameOrAlias.mockResolvedValue(undefined);
    mocks.insertJobSubmission.mockResolvedValue(publishedJob);
    mocks.getJobById.mockResolvedValue(publishedJob);

    const job = await submitJobForActor(
      {
        id: "550e8400-e29b-41d4-a716-446655440101",
        name: "Submitter",
        role: "member",
        createdAt: "2026-07-01T00:00:00.000Z",
        updatedAt: "2026-07-01T00:00:00.000Z",
      },
      {
        positionName: "Assistant Professor",
        university: "Example University",
        url: "https://example.edu/jobs/1",
        applicationUrl: "https://apply.example.edu/jobs/1",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        postedOn: "2026-04-15",
        region: "North America",
      },
    );

    expect(mocks.insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        auditAction: "job.published.direct",
        applicationUrl: "https://apply.example.edu/jobs/1",
        postedOn: "2026-04-15",
      }),
    );
    expect(mocks.insertJobSubmission).toHaveBeenCalledTimes(1);
    expect(job).toMatchObject({
      status: "published",
      url: "https://example.edu/jobs/1",
      applicationUrl: "https://apply.example.edu/jobs/1",
      postedOn: "2026-04-15",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      submissionPermalink: "https://isjobs.test/dashboard/submissions",
    });
  });

  it("returns a stable not-found error when the published job is absent", async () => {
    mocks.getPublishedJobBySlug.mockResolvedValue(undefined);

    await expect(getApiJobBySlug("missing-job")).rejects.toMatchObject({
      status: 404,
      code: "not_found",
      message: "Job not found.",
    });
  });

  it.each(["", "../private", "UPPERCASE", "x".repeat(241)])(
    "rejects the invalid slug %j before querying the database",
    async (slug) => {
      await expect(getApiJobBySlug(slug)).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
      });
      expect(mocks.getPublishedJobBySlug).not.toHaveBeenCalled();
    },
  );

  it("canonicalizes a partial edit and returns refreshed public history", async () => {
    const current = makeDatabaseJob({ status: "published" });
    const updated = {
      ...makeJobDetail(),
      university: "Canonical University",
      universityId: "550e8400-e29b-41d4-a716-446655440201",
      region: "Europe" as const,
      editHistory: [
        ...makeJobDetail().editHistory,
        {
          kind: "updated" as const,
          editedAt: "2026-07-16T12:00:00.000Z",
          changes: [],
        },
      ],
    };
    mocks.getPublishedJobBySlug.mockResolvedValueOnce(makeJobDetail());
    mocks.findUniversityByNameOrAlias.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440201",
      name: "Canonical University",
      slug: "canonical-university",
      website: "https://canonical.example",
      city: "Example City",
      stateProvince: "",
      country: "Example Country",
      region: "Europe",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      publishedJob: updated,
      waybackSourceUrl: "https://careers.example.edu/job/123",
    });

    const result = await updateJobForActor(
      makeActor("moderator"),
      current.slug,
      { university: "Canonical U", deadline: "2026-11-01" },
    );

    expect(mocks.updateJobByModerator).toHaveBeenCalledWith({
      actor: makeActor("moderator"),
      jobId: current.id,
      expectedStatus: "published",
      input: {
        deadline: "2026-11-01",
        university: "Canonical University",
        universityId: "550e8400-e29b-41d4-a716-446655440201",
        region: "Europe",
      },
    });
    expect(scheduleJobSnapshot).toHaveBeenCalledExactlyOnceWith("https://careers.example.edu/job/123");
    expect(result).not.toHaveProperty("waybackSourceUrl");
    expect(result).toMatchObject({
      university: "Canonical University",
      region: "Europe",
      status: "published",
      editHistory: expect.arrayContaining([expect.objectContaining({ kind: "updated" })]),
    });
  });

  it("does not request a snapshot for a successful no-op edit", async () => {
    const current = makeJobDetail();
    mocks.getPublishedJobBySlug.mockResolvedValue(current);
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      publishedJob: current,
    });

    await expect(updateJobForActor(
      makeActor("moderator"), current.slug, { deadline: current.deadline },
    )).resolves.toMatchObject({ status: "published" });
    expect(scheduleJobSnapshot).not.toHaveBeenCalled();
  });

  it("returns a stable forbidden error when the actor cannot edit the job", async () => {
    const current = makeDatabaseJob({ status: "published" });
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockRejectedValue(new Error("Unable to edit this job"));

    await expect(
      updateJobForActor(makeActor("member"), current.slug, { deadline: "2026-11-01" }),
    ).rejects.toMatchObject({ status: 403, code: "forbidden" });
  });

  it("passes a regular member to the ownership-aware edit transaction", async () => {
    const current = makeDatabaseJob({ status: "published" });
    const member = makeActor("member");
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      publishedJob: { ...makeJobDetail(), deadline: "2026-11-01" },
    });

    await expect(
      updateJobForActor(member, current.slug, { deadline: "2026-11-01" }),
    ).resolves.toMatchObject({ deadline: "2026-11-01" });

    expect(mocks.updateJobByModerator).toHaveBeenCalledWith(expect.objectContaining({
      actor: member,
      jobId: current.id,
      expectedStatus: "published",
    }));
  });

  it("accepts an empty application URL to clear it from a published job", async () => {
    const current = makeDatabaseJob({ status: "published" });
    const updated = {
      ...makeJobDetail(),
      applicationUrl: "",
      editHistory: [
        ...makeJobDetail().editHistory,
        {
          kind: "updated" as const,
          editedAt: "2026-07-16T12:00:00.000Z",
          changes: [
            {
              field: "applicationUrl" as const,
              previousValue: "https://apply.example.edu/jobs/1",
              newValue: "",
            },
          ],
        },
      ],
    };
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      publishedJob: updated,
    });

    const result = await updateJobForActor(
      makeActor("moderator"),
      current.slug,
      { applicationUrl: "" },
    );

    expect(mocks.updateJobByModerator).toHaveBeenCalledWith({
      actor: makeActor("moderator"),
      jobId: current.id,
      expectedStatus: "published",
      input: { applicationUrl: "" },
    });
    expect(result).toMatchObject({
      applicationUrl: "",
      editHistory: expect.arrayContaining([
        expect.objectContaining({
          changes: [
            expect.objectContaining({
              field: "applicationUrl",
              newValue: "",
            }),
          ],
        }),
      ]),
    });
  });

  it("resolves a public season slug before enforcing destination permission", async () => {
    const current = makeDatabaseJob({ status: "published" });
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.getSeasonBySlug.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440102",
      slug: "2027",
      name: "2027-28 Job Market",
      startsOn: "2027-06-01",
      endsOn: "2028-05-31",
      description: "",
      archiveNote: "",
      maintainers: [],
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    });
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2027",
      publishedJob: { ...makeJobDetail(), seasonSlug: "2027", seasonName: "2027-28 Job Market" },
    });

    await updateJobForActor(makeActor("moderator"), current.slug, { seasonSlug: "2027" });

    expect(mocks.getSeasonBySlug).toHaveBeenCalledWith("2027");
    expect(mocks.updateJobByModerator).toHaveBeenCalledWith(expect.objectContaining({
      input: { seasonId: "550e8400-e29b-41d4-a716-446655440102" },
    }));
  });

  it("returns not found when a published job is withdrawn before the edit lock", async () => {
    const current = makeDatabaseJob({ status: "published" });
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockRejectedValue(new Error("Published job not found"));

    await expect(
      updateJobForActor(makeActor("moderator"), current.slug, { deadline: "2026-11-01" }),
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("rejects empty job patches before database work", async () => {
    await expect(
      updateJobForActor(makeActor("moderator"), "assistant-professor-job-1", {}),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(mocks.getPublishedJobBySlug).not.toHaveBeenCalled();
  });

  it("leaves region unset for the locked-row merge when an edit introduces an unmatched university", async () => {
    const current = makeDatabaseJob({ status: "published" });
    const updated = {
      ...makeJobDetail(),
      university: "Unlisted University",
      universityId: null,
    };
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.findUniversityByNameOrAlias.mockResolvedValue(undefined);
    mocks.updateJobByModerator.mockResolvedValue({
      slug: current.slug,
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      publishedJob: updated,
    });

    await expect(
      updateJobForActor(makeActor("moderator"), "assistant-professor-job-1", {
        university: "Unlisted University",
      }),
    ).resolves.toMatchObject({
      university: "Unlisted University",
      universityId: null,
      region: "North America",
    });
    expect(mocks.updateJobByModerator).toHaveBeenCalledWith({
      actor: makeActor("moderator"),
      jobId: "job_1",
      expectedStatus: "published",
      input: { university: "Unlisted University", universityId: "" },
    });
  });

  it("rejects a region that conflicts with a canonical university", async () => {
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.getUniversityById.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440201",
      name: "Canonical University",
      slug: "canonical-university",
      website: "https://canonical.example",
      city: "Example City",
      stateProvince: "",
      country: "Example Country",
      region: "Europe",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await expect(
      updateJobForActor(makeActor("moderator"), "assistant-professor-job-1", {
        universityId: "550e8400-e29b-41d4-a716-446655440201",
        region: "North America",
      }),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(mocks.updateJobByModerator).not.toHaveBeenCalled();
  });

  it("maps edit duplicate detection to the public conflict contract", async () => {
    const current = makeDatabaseJob({ status: "published" });
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockRejectedValue(
      new Error("This job appears to already exist in the public database"),
    );

    await expect(
      updateJobForActor(makeActor("moderator"), current.slug, {
        url: "https://example.edu/jobs/duplicate",
      }),
    ).rejects.toMatchObject({ status: 409, code: "duplicate_job" });
  });

  it("maps an invalid locked priority deadline to the validation contract", async () => {
    const current = makeDatabaseJob({ status: "published", deadline: "" });
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.updateJobByModerator.mockRejectedValue(
      new Error("A priority deadline requires a deadline date"),
    );

    await expect(
      updateJobForActor(makeActor("moderator"), current.slug, {
        deadlineIsPriority: true,
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "validation_error",
      message: "A priority deadline requires a deadline date",
    });
  });

  it("unpublishes a job through the ownership-aware status transition", async () => {
    const actor = makeActor("member");
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.unpublishJobByActor.mockResolvedValue({
      slug: "assistant-professor-job-1",
      seasonSlug: "2026",
    });

    await expect(
      unpublishJobForActor(actor, "assistant-professor-job-1"),
    ).resolves.toEqual({
      slug: "assistant-professor-job-1",
      status: "archived",
      permalink: null,
      seasonPermalink: "https://isjobs.test/seasons/2026",
    });
    expect(mocks.unpublishJobByActor).toHaveBeenCalledWith({
      actor,
      jobId: "job_1",
    });
  });

  it("returns forbidden when the actor cannot unpublish the job", async () => {
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.unpublishJobByActor.mockRejectedValue(new Error("Unable to unpublish this job"));

    await expect(
      unpublishJobForActor(makeActor("member"), "assistant-professor-job-1"),
    ).rejects.toMatchObject({
      status: 403,
      code: "forbidden",
      message: "You do not have permission to unpublish this job.",
    });
  });

  it("returns not found when a job leaves the published state before unpublishing", async () => {
    mocks.getPublishedJobBySlug.mockResolvedValue(makeJobDetail());
    mocks.unpublishJobByActor.mockRejectedValue(new Error("Published job not found"));

    await expect(
      unpublishJobForActor(makeActor("moderator"), "assistant-professor-job-1"),
    ).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("rejects an invalid unpublish slug before database work", async () => {
    await expect(
      unpublishJobForActor(makeActor("member"), "../private"),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(mocks.getPublishedJobBySlug).not.toHaveBeenCalled();
    expect(mocks.unpublishJobByActor).not.toHaveBeenCalled();
  });
});

function makeActor(role: "member" | "moderator") {
  return {
    id: "550e8400-e29b-41d4-a716-446655440101",
    name: "API User",
    role,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  } as const;
}

function makeJob(): PublicJobRecord {
  return {
    id: "job_1",
    slug: "assistant-professor-job-1",
    positionName: "Assistant Professor",
    university: "Example University",
    universityId: "university_1",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-04-15",
    region: "North America",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
  };
}

function makeJobDetail(): PublicJobDetailRecord {
  const job = makeJob();
  return {
    ...job,
    editHistory: [{ kind: "published", editedAt: job.createdAt, changes: [] }],
  };
}

function makeDatabaseJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    ...makeJob(),
    canonicalUrl: "https://example.edu/jobs/1",
    status: "pending",
    source: "user_submission",
    seasonId: "550e8400-e29b-41d4-a716-446655440100",
    submittedBy: "550e8400-e29b-41d4-a716-446655440101",
    submitterAnonymous: false,
    approvedBy: null,
    approvedAt: null,
    ...overrides,
  };
}

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobRecord } from "@/lib/db/types";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";

const mocks = vi.hoisted(() => ({
  findUniversityByNameOrAlias: vi.fn(),
  getCurrentSeason: vi.fn(),
  getJobById: vi.fn(),
  getPublishedJobBySlug: vi.fn(),
  getUniversityById: vi.fn(),
  insertJobSubmission: vi.fn(),
  listPublishedJobs: vi.fn(),
  listSeasons: vi.fn(),
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
}));

vi.mock("@/lib/db/queries", () => ({
  findUniversityByNameOrAlias: mocks.findUniversityByNameOrAlias,
  getCurrentSeason: mocks.getCurrentSeason,
  getJobById: mocks.getJobById,
  getPublishedJobBySlug: mocks.getPublishedJobBySlug,
  getUniversityById: mocks.getUniversityById,
  insertJobSubmission: mocks.insertJobSubmission,
  listPublishedJobs: mocks.listPublishedJobs,
  listSeasons: mocks.listSeasons,
}));

import { getApiJobBySlug, listApiJobs, submitJobForActor } from "@/lib/services/jobs";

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

    const [job] = await listApiJobs({ q: "assistant", limit: 1 });

    expect(mocks.listPublishedJobs).toHaveBeenCalledWith({ q: "assistant", limit: 1 });
    expect(job).toMatchObject({
      url: "https://example.edu/jobs/1",
      postedOn: "2026-04-15",
      permalink: "https://isjobs.test/jobs/assistant-professor-job-1",
      seasonPermalink: "https://isjobs.test/seasons/2026",
      status: "published",
    });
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
        postedOn: "2026-04-15",
      }),
    );
    expect(mocks.insertJobSubmission).toHaveBeenCalledTimes(1);
    expect(job).toMatchObject({
      status: "published",
      url: "https://example.edu/jobs/1",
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
});

function makeJob(): PublicJobRecord {
  return {
    id: "job_1",
    slug: "assistant-professor-job-1",
    positionName: "Assistant Professor",
    university: "Example University",
    universityId: "university_1",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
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

import { describe, expect, it } from "vitest";

import type { JobRecord } from "@/lib/db/types";
import {
  describeJobSort,
  jobSortEquals,
  jobSortQuery,
  nextJobSort,
  normalizeJobSort,
  privateJobsDefaultSort,
  publicJobsDefaultSort,
  seasonJobsDefaultSort,
  sortJobsByDate,
  type JobSort,
} from "@/lib/job-sort";

describe("job sorting", () => {
  it("normalizes fields with their natural direction defaults", () => {
    expect(normalizeJobSort({})).toEqual(publicJobsDefaultSort);
    expect(normalizeJobSort({ sort: "deadline" })).toEqual(publicJobsDefaultSort);
    expect(normalizeJobSort({ sort: "posted" })).toEqual({ key: "posted", direction: "desc" });
    expect(normalizeJobSort({ sort: "added" })).toEqual(privateJobsDefaultSort);
    expect(normalizeJobSort({}, seasonJobsDefaultSort)).toEqual(seasonJobsDefaultSort);
    expect(normalizeJobSort({ sort: "deadline" }, seasonJobsDefaultSort)).toEqual({
      key: "deadline",
      direction: "asc",
    });
  });

  it("accepts an explicit direction and safely normalizes malformed parameters", () => {
    expect(normalizeJobSort({ sort: "posted", direction: "asc" })).toEqual({
      key: "posted",
      direction: "asc",
    });
    expect(
      normalizeJobSort({ sort: ["added", "deadline"], direction: ["asc", "desc"] }),
    ).toEqual({ key: "added", direction: "asc" });
    expect(normalizeJobSort({ sort: "unsupported", direction: "sideways" })).toEqual(
      publicJobsDefaultSort,
    );
    expect(
      normalizeJobSort(
        { sort: "unsupported", direction: "sideways" },
        seasonJobsDefaultSort,
      ),
    ).toEqual(seasonJobsDefaultSort);
    expect(normalizeJobSort({}, privateJobsDefaultSort)).toEqual(privateJobsDefaultSort);
    expect(
      normalizeJobSort({ direction: "asc" }, privateJobsDefaultSort),
    ).toEqual(privateJobsDefaultSort);
  });

  it("switches fields using their defaults and toggles the active field", () => {
    expect(nextJobSort(publicJobsDefaultSort, "posted")).toEqual({
      key: "posted",
      direction: "desc",
    });
    expect(nextJobSort({ key: "posted", direction: "desc" }, "posted")).toEqual({
      key: "posted",
      direction: "asc",
    });
  });

  it("compares, describes, and serializes sort state", () => {
    expect(jobSortEquals(publicJobsDefaultSort, { key: "deadline", direction: "asc" })).toBe(true);
    expect(jobSortEquals(publicJobsDefaultSort, privateJobsDefaultSort)).toBe(false);
    expect(jobSortEquals(seasonJobsDefaultSort, privateJobsDefaultSort)).toBe(true);
    expect(describeJobSort(publicJobsDefaultSort)).toBe("Deadline (soonest first)");
    expect(describeJobSort(seasonJobsDefaultSort)).toBe(
      "Added to IS Jobs (newest first)",
    );
    expect(describeJobSort({ key: "deadline", direction: "desc" })).toBe(
      "Deadline (latest first)",
    );
    expect(describeJobSort({ key: "posted", direction: "desc" })).toBe(
      "Job posted (newest first)",
    );
    expect(describeJobSort({ key: "added", direction: "asc" })).toBe(
      "Added to IS Jobs (oldest first)",
    );
    expect(jobSortQuery(publicJobsDefaultSort, publicJobsDefaultSort)).toEqual({});
    expect(jobSortQuery(seasonJobsDefaultSort, seasonJobsDefaultSort)).toEqual({});
    expect(
      jobSortQuery({ key: "deadline", direction: "asc" }, seasonJobsDefaultSort),
    ).toEqual({ sort: "deadline", direction: "asc" });
    expect(
      jobSortQuery({ key: "posted", direction: "asc" }, publicJobsDefaultSort),
    ).toEqual({ sort: "posted", direction: "asc" });
  });

  it.each<[JobSort, string[]]>([
    [{ key: "deadline", direction: "asc" }, ["early", "newer", "a", "b", "empty"]],
    [{ key: "deadline", direction: "desc" }, ["newer", "a", "b", "early", "empty"]],
    [{ key: "posted", direction: "asc" }, ["newer", "a", "b", "early", "empty"]],
    [{ key: "posted", direction: "desc" }, ["early", "newer", "a", "b", "empty"]],
    [{ key: "added", direction: "asc" }, ["early", "a", "b", "newer", "empty"]],
    [{ key: "added", direction: "desc" }, ["empty", "newer", "b", "a", "early"]],
  ])("sorts a copied collection using %o", (sort, expectedIds) => {
    const jobs = makeJobs();

    const sorted = sortJobsByDate(jobs, sort);

    expect(sorted.map((job) => job.id)).toEqual(expectedIds);
    expect(sorted).not.toBe(jobs);
    expect(jobs.map((job) => job.id)).toEqual(["b", "empty", "early", "newer", "a"]);
  });
});

function makeJobs(): JobRecord[] {
  return [
    makeJob({ id: "b" }),
    makeJob({
      id: "empty",
      deadline: "",
      postedOn: "",
      createdAt: "2026-07-01T00:00:00.000Z",
    }),
    makeJob({
      id: "early",
      deadline: "2026-09-01",
      postedOn: "2026-08-01",
      createdAt: "2026-04-01T00:00:00.000Z",
    }),
    makeJob({
      id: "newer",
      createdAt: "2026-06-01T00:00:00.000Z",
    }),
    makeJob({ id: "a" }),
  ];
}

function makeJob(overrides: Partial<JobRecord>): JobRecord {
  return {
    id: "job",
    slug: "job",
    positionName: "Assistant Professor",
    university: "Example University",
    universityId: null,
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs",
    applicationUrl: "",
    canonicalUrl: "https://example.edu/jobs",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-01",
    region: "North America",
    status: "published",
    source: "test",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026-27 Job Market",
    submittedBy: null,
    submitterAnonymous: false,
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

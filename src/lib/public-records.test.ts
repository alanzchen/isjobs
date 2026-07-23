import { describe, expect, it } from "vitest";

import type { JobRecord, SeasonRecord } from "@/lib/db/types";
import {
  publicJobEditFields,
  toPublicJobDetailRecord,
  toPublicJobRecord,
  toPublicSeasonRecord,
} from "@/lib/public-records";

describe("public record boundaries", () => {
  it("allows public date and deadline-policy changes in edit history", () => {
    expect(publicJobEditFields).toContain("postedOn");
    expect(publicJobEditFields).toContain("deadlineIsPriority");
  });

  it("allowlists public job fields without actor or moderation identifiers", () => {
    const result = toPublicJobRecord(makeJob());

    expect(result).toEqual({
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
      seasonName: "2026-27 Job Market",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-02T00:00:00.000Z",
    });
    expect(result).not.toHaveProperty("submittedBy");
    expect(result).not.toHaveProperty("approvedBy");
    expect(result).not.toHaveProperty("canonicalUrl");
    expect(result).not.toHaveProperty("status");
    expect(publicJobEditFields).toContain("applicationUrl");
  });

  it("allowlists a display name for credited contributions", () => {
    const result = toPublicJobRecord(
      makeJob({ submitterAnonymous: false, submitterName: "Ada Lovelace" }),
    );

    expect(result.submitterName).toBe("Ada Lovelace");
    expect(result).not.toHaveProperty("submittedBy");
    expect(result).not.toHaveProperty("email");
    expect(result).not.toHaveProperty("role");
  });

  it("omits public credit for anonymous contributions", () => {
    const result = toPublicJobRecord(
      makeJob({ submitterAnonymous: true, submitterName: "Ada Lovelace" }),
    );

    expect(result).not.toHaveProperty("submitterName");
  });

  it("starts sample job detail history without copying private job fields", () => {
    const result = toPublicJobDetailRecord(makeJob());

    expect(result.editHistory).toEqual([
      {
        kind: "published",
        editedAt: "2026-05-01T00:00:00.000Z",
        changes: [],
      },
    ]);
    expect(result.editHistory[0]).not.toHaveProperty("actorId");
    expect(result.editHistory[0]).not.toHaveProperty("metadata");
  });

  it("allowlists public season and maintainer display fields", () => {
    const result = toPublicSeasonRecord(makeSeason());

    expect(result.maintainers).toEqual([
      {
        name: "Season Maintainer",
        affiliation: "Example University",
        url: "https://example.edu/maintainer",
        displayOrder: 1,
      },
    ]);
    expect(result.maintainers[0]).not.toHaveProperty("userId");
    expect(result.maintainers[0]).not.toHaveProperty("id");
  });

  it("derives public season names from the canonical slug", () => {
    expect(toPublicJobRecord(makeJob({ seasonName: "Stored label" })).seasonName).toBe(
      "2026-27 Job Market",
    );
    expect(toPublicSeasonRecord({ ...makeSeason(), name: "Stored label" }).name).toBe(
      "2026-27 Job Market",
    );
  });

  it("fails fast if an internal record violates the canonical season slug invariant", () => {
    expect(() =>
      toPublicJobRecord(
        makeJob({
          seasonSlug: "2026-27",
          seasonName: "Legacy 2026-27 Job Market",
        }),
      ),
    ).toThrow("Season slug must be exactly four digits");
    expect(() =>
      toPublicSeasonRecord({
        ...makeSeason(),
        slug: "2026-27",
        name: "Legacy 2026-27 Job Market",
      }),
    ).toThrow("Season slug must be exactly four digits");
  });
});

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: "job_1",
    slug: "assistant-professor-job-1",
    positionName: "Assistant Professor",
    university: "Example University",
    universityId: "university_1",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    canonicalUrl: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-04-15",
    region: "North America",
    status: "published",
    source: "user_submission",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: "user_submitter",
    submitterAnonymous: true,
    approvedBy: "user_moderator",
    approvedAt: "2026-05-01T00:00:00.000Z",
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
    ...overrides,
  };
}

function makeSeason(): SeasonRecord {
  return {
    id: "season_2026",
    slug: "2026",
    name: "2026 Job Market",
    startsOn: "2026-05-01",
    endsOn: "2027-04-30",
    description: "Current season",
    archiveNote: "",
    maintainers: [
      {
        id: "maintainer_1",
        seasonId: "season_2026",
        name: "Season Maintainer",
        affiliation: "Example University",
        url: "https://example.edu/maintainer",
        displayOrder: 1,
        userId: "user_maintainer",
      },
    ],
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
  };
}

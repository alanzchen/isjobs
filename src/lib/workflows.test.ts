import { describe, expect, it } from "vitest";

import {
  createApplicationDraft,
  createJobSubmission,
  createPrivateJobApplicationDraft,
  createPublicJobApplicationDraft,
} from "@/lib/workflows";

describe("job submission workflow", () => {
  it("publishes guest submissions immediately without an owner", async () => {
    const result = await createJobSubmission({
      actor: undefined,
      input: {
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/guest",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        deadlineIsPriority: true,
        postedOn: "2026-07-15",
        region: "North America",
      },
      existingJobs: [],
    });

    expect(result.status).toBe("published");
    expect(result.submittedBy).toBeNull();
    expect(result.submitterAnonymous).toBe(true);
    expect(result.auditAction).toBe("job.published.direct");
    expect(result.deadlineIsPriority).toBe(true);
    expect(result.postedOn).toBe("2026-07-15");
    expect(result.applicationUrl).toBe("");
  });

  it("publishes signed-in member submissions immediately", async () => {
    const result = await createJobSubmission({
      actor: { id: "user_1", role: "member" },
      input: {
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/member-public",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        region: "North America",
      },
      existingJobs: [],
    });

    expect(result.status).toBe("published");
    expect(result.submittedBy).toBe("user_1");
    expect(result.submitterAnonymous).toBe(false);
    expect(result.auditAction).toBe("job.published.direct");
  });

  it("publishes regular member submissions immediately", async () => {
    const result = await createJobSubmission({
      actor: { id: "user_1", role: "member" },
      input: {
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/42",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        region: "North America",
      },
      existingJobs: [],
    });

    expect(result.status).toBe("published");
    expect(result.auditAction).toBe("job.published.direct");
  });

  it("publishes trusted submitter jobs immediately", async () => {
    const result = await createJobSubmission({
      actor: { id: "user_1", role: "trusted_submitter" },
      input: {
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/42",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        region: "North America",
      },
      existingJobs: [],
    });

    expect(result.status).toBe("published");
    expect(result.auditAction).toBe("job.published.direct");
  });

  it("keeps ownership while marking anonymous submissions", async () => {
    const result = await createJobSubmission({
      actor: { id: "user_1", role: "member" },
      input: {
        positionName: "Assistant Professor in Information Systems",
        university: "Example University",
        schoolDepartment: "School of Business",
        url: "https://example.edu/jobs/anonymous",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        region: "North America",
        submitterAnonymous: true,
      },
      existingJobs: [],
    });

    expect(result.submittedBy).toBe("user_1");
    expect(result.submitterAnonymous).toBe(true);
  });

  it("rejects duplicate job submissions before moderation", async () => {
    await expect(
      createJobSubmission({
        actor: { id: "user_1", role: "member" },
        input: {
          positionName: "Different name",
          university: "Different University",
          schoolDepartment: "",
          url: "https://example.edu/jobs/42?utm_source=form",
          type: ["Assistant Professor"],
          tenureTrack: "tenure_track",
          deadline: "2026-10-01",
          region: "North America",
        },
        existingJobs: [
          {
            id: "job_existing",
            seasonId: null,
            positionName: "Assistant Professor",
            university: "Example University",
            schoolDepartment: "School of Business",
            url: "https://example.edu/jobs/42",
          },
        ],
      }),
    ).rejects.toThrow("This job appears to already exist");
  });
});

describe("application tracker workflow", () => {
  it("creates a default private tracker record from a public job", () => {
    const jobId = "550e8400-e29b-41d4-a716-446655440000";
    const result = createPublicJobApplicationDraft({
      actor: { id: "user_1", role: "member" },
      jobId,
    });

    expect(result.userId).toBe("user_1");
    expect(result.jobId).toBe(jobId);
    expect(result.status).toBe("saved");
    expect(result.priority).toBe("medium");
    expect(result.externalTitle).toBe("");
    expect(result.auditAction).toBe("application.created");
  });

  it("creates private applications scoped to the current user", () => {
    const seasonId = "550e8400-e29b-41d4-a716-446655440100";
    const result = createApplicationDraft({
      actor: { id: "user_1", role: "member" },
      input: {
        seasonId,
        jobId: "550e8400-e29b-41d4-a716-446655440000",
        status: "saved",
        priority: "medium",
        deadline: "2026-10-01",
        notes: "Ask advisor about fit.",
      },
    });

    expect(result.userId).toBe("user_1");
    expect(result.seasonId).toBe(seasonId);
    expect(result.status).toBe("saved");
    expect(result.auditAction).toBe("application.created");
  });

  it("creates a private tracker record from the submit job form fields", () => {
    const seasonId = "550e8400-e29b-41d4-a716-446655440100";
    const result = createPrivateJobApplicationDraft({
      actor: { id: "user_1", role: "member" },
      input: {
        seasonId,
        positionName: "Assistant Professor in Responsible AI",
        university: "Private Tech Institute",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/private",
        applicationUrl: "https://apply.example.edu/jobs/private",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-12-15",
        deadlineIsPriority: true,
        postedOn: "2026-07-15",
        region: "North America",
      },
    });

    expect(result.userId).toBe("user_1");
    expect(result.seasonId).toBe(seasonId);
    expect(result.externalTitle).toBe("Assistant Professor in Responsible AI");
    expect(result.externalOrganization).toBe("Private Tech Institute");
    expect(result.externalUrl).toBe("https://apply.example.edu/jobs/private");
    expect(result.deadline).toBe("2026-12-15");
    expect(result.status).toBe("saved");
    expect(result.notes).toContain("Department: Information Systems");
    expect(result.notes).toContain("Deadline policy: Priority, then rolling");
    expect(result.notes).toContain("Job posted: 2026-07-15");
    expect(result.notes).toContain("Region: North America");
  });

  it("requires either a public job or an external opportunity title", () => {
    expect(() =>
      createApplicationDraft({
        actor: { id: "user_1", role: "member" },
        input: {
          status: "saved",
          priority: "medium",
          deadline: "",
          notes: "",
        },
      }),
    ).toThrow("Track either a public job or an external opportunity title");
  });

  it("requires an internal season for an external opportunity", () => {
    expect(() =>
      createApplicationDraft({
        actor: { id: "user_1", role: "member" },
        input: { externalTitle: "External role" },
      }),
    ).toThrow("A tracker season is required for an external opportunity");
  });
});

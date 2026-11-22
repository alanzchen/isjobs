import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  approveJobAction,
  reopenJobAction,
  republishJobAction,
  submitJobAction,
  updateModerationJobAction,
  updateSubmittedJobAction,
} from "@/app/actions/jobs";
import { initialModerationActionState } from "@/lib/action-states";
import { getCurrentUser, requireModerator, requireUser } from "@/lib/auth";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getSeasonBySlug,
  insertApplication,
  insertJobSubmission,
  moderateJob,
  updateJobByModerator,
} from "@/lib/db/queries";
import type { JobEditActionState } from "@/lib/job-edit-state";
import { initialJobSubmissionActionState } from "@/lib/job-submission-state";
import { scheduleJobSnapshot } from "@/lib/services/wayback";

vi.mock("@/lib/services/wayback", () => ({ scheduleJobSnapshot: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
  requireModerator: vi.fn(),
  requireUser: vi.fn(),
}));
vi.mock("@/lib/db/queries", () => ({
  findUniversityByNameOrAlias: vi.fn(),
  getCurrentSeason: vi.fn(),
  getSeasonBySlug: vi.fn(),
  insertApplication: vi.fn(),
  insertJobSubmission: vi.fn(),
  moderateJob: vi.fn(),
  updateJobByModerator: vi.fn(),
}));

describe("submitJobAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(getCurrentSeason).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440020",
      slug: "2026",
      name: "2026 Job Market",
      startsOn: "2026-06-01",
      endsOn: "2027-05-31",
      description: "",
      archiveNote: "",
      maintainers: [],
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(findUniversityByNameOrAlias).mockResolvedValue(undefined);
  });

  it("returns aligned field errors for browser-valid but schema-invalid input", async () => {
    const state = await submitJobAction(
      initialJobSubmissionActionState,
      makeFormData({
        positionName: "A",
        university: "X",
        url: "javascript:alert(1)",
        tenureTrack: "tenure_track",
        region: "North America",
      }),
    );

    expect(state.status).toBe("error");
    expect(state.fieldErrors).toMatchObject({
      positionName: expect.any(String),
      university: expect.any(String),
      url: expect.any(String),
      type: expect.any(String),
    });
    expect(insertJobSubmission).not.toHaveBeenCalled();
  });

  it("returns a duplicate error while preserving safe values", async () => {
    vi.mocked(insertJobSubmission).mockRejectedValue(
      new Error("This job appears to already exist"),
    );

    const state = await submitJobAction(initialJobSubmissionActionState, validJobFormData());

    expect(state.message).toBe("This job appears to already exist");
    expect(state.values).toMatchObject({
      positionName: "Assistant Professor",
      university: "Example University",
      type: ["Assistant Professor"],
    });
    expect(insertJobSubmission).toHaveBeenCalledOnce();
  });

  it("hides unexpected persistence errors", async () => {
    vi.mocked(insertJobSubmission).mockRejectedValue(new Error("postgres connection host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await submitJobAction(initialJobSubmissionActionState, validJobFormData());

    expect(state.message).toMatch(/^Unable to submit this job\. Reference: [0-9a-f-]+$/);
    expect(state.message).not.toContain("postgres");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("publishes a signed-in dashboard submission and redirects publicly", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);

    await submitJobAction(initialJobSubmissionActionState, validJobFormData());

    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        auditAction: "job.published.direct",
        applicationUrl: "https://apply.example.edu/jobs/1",
        postedOn: "2026-07-15",
      }),
    );
    expect(redirect).toHaveBeenCalledWith(
      expect.stringMatching(/^\/jobs\/assistant-professor-example-university-/),
    );
    expect(updateTag).toHaveBeenCalledWith("public-jobs");
    expect(updateTag).toHaveBeenCalledWith(
      expect.stringMatching(/^public-job:assistant-professor-example-university-/),
    );
    expect(insertApplication).not.toHaveBeenCalled();
  });

  it("uses the original post URL when the same-URL toggle is checked", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);
    const formData = validJobFormData();
    formData.set("applicationUrlSameAsOriginal", "true");

    await submitJobAction(initialJobSubmissionActionState, formData);

    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://example.edu/jobs/1",
        applicationUrl: "https://example.edu/jobs/1",
      }),
    );
  });

  it("persists the priority-then-rolling deadline policy", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);
    const formData = validJobFormData();
    formData.set("deadlineIsPriority", "true");

    await submitJobAction(initialJobSubmissionActionState, formData);

    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        deadline: "2026-10-01",
        deadlineIsPriority: true,
      }),
    );
  });

  it("rejects a priority policy without a deadline", async () => {
    const formData = validJobFormData();
    formData.set("deadline", "");
    formData.set("deadlineIsPriority", "true");

    const state = await submitJobAction(initialJobSubmissionActionState, formData);

    expect(state).toMatchObject({
      status: "error",
      fieldErrors: {
        deadlineIsPriority: "Enter a deadline date before marking it as priority",
      },
    });
    expect(insertJobSubmission).not.toHaveBeenCalled();
  });

  it("returns an application URL field error without rejecting an omitted URL", async () => {
    const invalid = validJobFormData();
    invalid.set("applicationUrl", "javascript:alert(1)");
    const invalidState = await submitJobAction(initialJobSubmissionActionState, invalid);

    expect(invalidState.fieldErrors.applicationUrl).toEqual(expect.any(String));
    expect(insertJobSubmission).not.toHaveBeenCalled();

    const omitted = validJobFormData();
    omitted.delete("applicationUrl");
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);
    await submitJobAction(initialJobSubmissionActionState, omitted);
    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({ applicationUrl: "" }),
    );
  });

  it("publishes a guest submission immediately without an owner", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);

    await submitJobAction(initialJobSubmissionActionState, publicJobFormData());

    expect(requireUser).not.toHaveBeenCalled();
    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        submittedBy: null,
        submitterAnonymous: true,
      }),
    );
    expect(redirect).toHaveBeenCalledWith(
      expect.stringMatching(/^\/jobs\/assistant-professor-example-university-/),
    );
  });

  it("publishes a signed-in public submission immediately with ownership", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);

    await submitJobAction(initialJobSubmissionActionState, publicJobFormData());

    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "published",
        submittedBy: "550e8400-e29b-41d4-a716-446655440010",
        submitterAnonymous: false,
      }),
    );
    expect(redirect).toHaveBeenCalledWith(expect.stringMatching(/^\/jobs\//));
  });

  it("ignores a forged tracker season for a public submission", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);
    const formData = publicJobFormData();
    formData.set("trackerSeasonSlug", "2025");

    await submitJobAction(initialJobSubmissionActionState, formData);

    expect(getSeasonBySlug).not.toHaveBeenCalled();
    expect(insertJobSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        seasonId: "550e8400-e29b-41d4-a716-446655440020",
      }),
    );
  });

  it("rejects a forged guest private-tracker submission", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);
    const formData = publicJobFormData();
    formData.set("keepPrivate", "true");

    const state = await submitJobAction(initialJobSubmissionActionState, formData);

    expect(state).toMatchObject({
      status: "error",
      message: "Sign in to save this job privately.",
    });
    expect(insertApplication).not.toHaveBeenCalled();
    expect(insertJobSubmission).not.toHaveBeenCalled();
  });

  it("creates only a tracker entry for a signed-in private submission", async () => {
    vi.mocked(insertApplication).mockResolvedValue({
      id: "application_private",
      seasonSlug: "2026",
    } as never);
    const formData = publicJobFormData();
    formData.set("keepPrivate", "true");

    await submitJobAction(initialJobSubmissionActionState, formData);

    expect(insertApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "550e8400-e29b-41d4-a716-446655440010",
        externalTitle: "Assistant Professor",
        externalUrl: "https://apply.example.edu/jobs/1",
        notes: expect.stringContaining("Job posted: 2026-07-15"),
      }),
    );
    expect(insertJobSubmission).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith(
      "/dashboard/tracker/application_private?season=2026",
    );
  });

  it("saves a private job to the explicitly selected tracker season", async () => {
    vi.mocked(getSeasonBySlug).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440030",
      slug: "2025",
      name: "2025-26 Job Market",
      startsOn: "2025-06-01",
      endsOn: "2026-05-31",
      description: "",
      archiveNote: "",
      maintainers: [],
      createdAt: "2025-05-01T00:00:00.000Z",
      updatedAt: "2025-05-01T00:00:00.000Z",
    });
    vi.mocked(insertApplication).mockResolvedValue({
      id: "application_private",
      seasonSlug: "2025",
    } as never);
    const formData = publicJobFormData();
    formData.set("keepPrivate", "true");
    formData.set("trackerSeasonSlug", "2025");

    await submitJobAction(initialJobSubmissionActionState, formData);

    expect(getSeasonBySlug).toHaveBeenCalledWith("2025");
    expect(insertApplication).toHaveBeenCalledWith(
      expect.objectContaining({ seasonId: "550e8400-e29b-41d4-a716-446655440030" }),
    );
    expect(redirect).toHaveBeenCalledWith(
      "/dashboard/tracker/application_private?season=2025",
    );
  });

  it("rejects an unknown private tracker season before persistence", async () => {
    vi.mocked(getSeasonBySlug).mockResolvedValue(undefined);
    const formData = publicJobFormData();
    formData.set("keepPrivate", "true");
    formData.set("trackerSeasonSlug", "2035");

    const state = await submitJobAction(initialJobSubmissionActionState, formData);

    expect(state).toMatchObject({
      status: "error",
      message: "Select a valid tracker season and try again.",
    });
    expect(insertApplication).not.toHaveBeenCalled();
    expect(insertJobSubmission).not.toHaveBeenCalled();
  });

  it("does not convert Next's redirect signal into a persistence error", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);
    vi.mocked(redirect).mockImplementationOnce(() => {
      throw new Error("NEXT_REDIRECT");
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      submitJobAction(initialJobSubmissionActionState, validJobFormData()),
    ).rejects.toThrow("NEXT_REDIRECT");

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe("moderation actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireModerator).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "Moderator",
      role: "moderator",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(requireUser).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440011",
      name: "Submitter",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(findUniversityByNameOrAlias).mockResolvedValue(undefined);
    vi.mocked(moderateJob).mockResolvedValue({
      slug: "moderated-job",
      seasonSlug: "2026",
    });
  });

  it("returns recoverable feedback for stale moderation requests", async () => {
    vi.mocked(moderateJob).mockRejectedValue(new Error("Unable to moderate this job"));

    const result = await approveJobAction(
      initialModerationActionState,
      moderationFormData("550e8400-e29b-41d4-a716-446655440000"),
    );

    expect(result).toEqual({
      status: "error",
      message: "This job changed or you no longer have permission. Refresh and try again.",
    });
  });

  it("hides unexpected moderation details behind a correlation reference", async () => {
    vi.mocked(moderateJob).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await approveJobAction(
      initialModerationActionState,
      moderationFormData("550e8400-e29b-41d4-a716-446655440000"),
    );

    expect(result.message).toMatch(/^Unable to moderate job\. Reference: [0-9a-f-]+$/);
    expect(result.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("returns success after moderation", async () => {
    const result = await approveJobAction(
      initialModerationActionState,
      moderationFormData("550e8400-e29b-41d4-a716-446655440000"),
    );

    expect(result).toEqual({ status: "success", message: "Job approved." });
    expect(updateTag).toHaveBeenCalledWith("public-jobs");
    expect(updateTag).toHaveBeenCalledWith("public-job:moderated-job");
    expect(revalidatePath).toHaveBeenCalledWith("/jobs/moderated-job");
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2026");
  });

  it("supports recovery transitions with the correct cache behavior", async () => {
    const reopened = await reopenJobAction(
      initialModerationActionState,
      moderationFormData("550e8400-e29b-41d4-a716-446655440000"),
    );
    expect(reopened).toEqual({ status: "success", message: "Job reopened for review." });
    expect(updateTag).toHaveBeenCalledWith("public-jobs");

    vi.mocked(updateTag).mockClear();
    const republished = await republishJobAction(
      initialModerationActionState,
      moderationFormData("550e8400-e29b-41d4-a716-446655440000"),
    );
    expect(republished).toEqual({ status: "success", message: "Job republished." });
    expect(updateTag).toHaveBeenCalledWith("public-jobs");
  });

  it("edits a job using a canonical institution and revalidates affected public pages", async () => {
    vi.mocked(findUniversityByNameOrAlias).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440004",
      name: "Canonical University",
      slug: "canonical-university",
      website: "https://example.edu",
      city: "Example City",
      stateProvince: "",
      country: "Example Country",
      region: "Europe",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    vi.mocked(updateJobByModerator).mockResolvedValue({
      slug: "stable-job-slug",
      status: "published",
      previousSeasonSlug: "2025",
      nextSeasonSlug: "2026",
      waybackSourceUrl: "https://careers.example.edu/job/123",
    });

    const result = await updateModerationJobAction(initialJobEditState(), validJobEditFormData());
    expect(scheduleJobSnapshot).toHaveBeenCalledExactlyOnceWith("https://careers.example.edu/job/123");

    expect(result).toMatchObject({
      status: "success",
      message: "Job updated.",
      values: { university: "Canonical University", region: "Europe" },
    });
    expect(updateJobByModerator).toHaveBeenCalledWith(expect.objectContaining({
      actor: expect.objectContaining({ role: "moderator" }),
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      input: expect.objectContaining({
        universityId: "550e8400-e29b-41d4-a716-446655440004",
        university: "Canonical University",
        postedOn: "2026-07-15",
        region: "Europe",
      }),
    }));
    expect(revalidatePath).toHaveBeenCalledWith("/jobs/stable-job-slug");
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2025");
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2026");
  });

  it("returns recoverable guidance when a job edit loses authorization", async () => {
    vi.mocked(updateJobByModerator).mockRejectedValue(
      new Error("You do not have permission to move this job to that season"),
    );

    const result = await updateModerationJobAction(initialJobEditState(), validJobEditFormData());

    expect(result).toMatchObject({
      status: "error",
      message: "You do not have permission to move this job to that season",
    });
  });

  it("hides unexpected university lookup failures behind a correlation reference", async () => {
    vi.mocked(findUniversityByNameOrAlias).mockRejectedValue(
      new Error("database connection detail"),
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await updateModerationJobAction(
      initialJobEditState(),
      validJobEditFormData(),
    );

    expect(result).toMatchObject({
      status: "error",
      message: expect.stringMatching(/^Unable to update job\. Reference: [0-9a-f-]+$/),
    });
    expect(result.message).not.toContain("database");
    expect(requireModerator).toHaveBeenCalledOnce();
    expect(updateJobByModerator).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("normalizes the edit application URL when the same-URL toggle is checked", async () => {
    vi.mocked(updateJobByModerator).mockResolvedValue({
      slug: "stable-job-slug",
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
    });
    const formData = validJobEditFormData();
    formData.set("applicationUrlSameAsOriginal", "true");

    await updateModerationJobAction(initialJobEditState(), formData);

    expect(updateJobByModerator).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          url: "https://example.edu/jobs/1",
          applicationUrl: "https://example.edu/jobs/1",
        }),
      }),
    );
  });

  it("passes a priority deadline policy through job edits", async () => {
    vi.mocked(updateJobByModerator).mockResolvedValue({
      slug: "stable-job-slug",
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
    });
    const formData = validJobEditFormData();
    formData.set("deadlineIsPriority", "true");

    await updateModerationJobAction(initialJobEditState(), formData);

    expect(updateJobByModerator).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          deadline: "2026-10-01",
          deadlineIsPriority: true,
        }),
      }),
    );
  });

  it("rejects a priority edit without a deadline before persistence", async () => {
    const formData = validJobEditFormData();
    formData.set("deadline", "");
    formData.set("deadlineIsPriority", "true");

    const result = await updateModerationJobAction(initialJobEditState(), formData);

    expect(result).toMatchObject({
      status: "error",
      fieldErrors: {
        deadlineIsPriority: "Enter a deadline date before marking it as priority",
      },
    });
    expect(updateJobByModerator).not.toHaveBeenCalled();
  });

  it("lets a signed-in submitter update an owned job through the owner-authorized query", async () => {
    vi.mocked(updateJobByModerator).mockResolvedValue({
      slug: "stable-job-slug",
      status: "published",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
    });

    const result = await updateSubmittedJobAction(initialJobEditState(), validJobEditFormData());

    expect(result).toMatchObject({ status: "success", message: "Job updated." });
    expect(updateJobByModerator).toHaveBeenCalledWith(expect.objectContaining({
      actor: expect.objectContaining({
        id: "550e8400-e29b-41d4-a716-446655440011",
        role: "member",
      }),
    }));
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/submissions");
  });
});

function validJobFormData(): FormData {
  return makeFormData({
    positionName: "Assistant Professor",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    postedOn: "2026-07-15",
    region: "North America",
  });
}

function publicJobFormData(): FormData {
  const formData = validJobFormData();
  formData.set("submissionMode", "public_immediate");
  return formData;
}

function makeFormData(values: Record<string, string | string[]>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      formData.append(key, item);
    }
  }
  return formData;
}

function moderationFormData(jobId: string): FormData {
  const formData = new FormData();
  formData.set("jobId", jobId);
  return formData;
}

function validJobEditFormData(): FormData {
  return makeFormData({
    jobId: "550e8400-e29b-41d4-a716-446655440000",
    seasonId: "550e8400-e29b-41d4-a716-446655440003",
    positionName: "Assistant Professor",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    postedOn: "2026-07-15",
    region: "North America",
  });
}

function initialJobEditState(): JobEditActionState {
  return {
    status: "idle",
    message: "",
    fieldErrors: {},
    values: {
      seasonId: "550e8400-e29b-41d4-a716-446655440003",
      positionName: "Assistant Professor",
      university: "Example University",
      schoolDepartment: "Information Systems",
      url: "https://example.edu/jobs/1",
      applicationUrl: "https://apply.example.edu/jobs/1",
      applicationUrlSameAsOriginal: false,
      type: ["Assistant Professor"],
      tenureTrack: "tenure_track",
      deadline: "2026-10-01",
      deadlineIsPriority: false,
      postedOn: "2026-07-15",
      region: "North America",
    },
  };
}

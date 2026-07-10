import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submitJobAction } from "@/app/actions/jobs";
import { requireUser } from "@/lib/auth";
import {
  findUniversityByNameOrAlias,
  getCurrentSeason,
  getExistingJobIdentities,
  insertApplication,
  insertJobSubmission,
} from "@/lib/db/queries";
import { initialJobSubmissionActionState } from "@/lib/job-submission-state";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireModerator: vi.fn(), requireUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  findUniversityByNameOrAlias: vi.fn(),
  getCurrentSeason: vi.fn(),
  getExistingJobIdentities: vi.fn(),
  insertApplication: vi.fn(),
  insertJobSubmission: vi.fn(),
  moderateJob: vi.fn(),
}));

describe("submitJobAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "Test User",
      email: "test@example.edu",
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
    vi.mocked(getExistingJobIdentities).mockResolvedValue([]);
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
    vi.mocked(getExistingJobIdentities).mockResolvedValue([
      {
        id: "job_existing",
        positionName: "Assistant Professor",
        university: "Example University",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/1",
      },
    ]);

    const state = await submitJobAction(initialJobSubmissionActionState, validJobFormData());

    expect(state.message).toBe("This job appears to already exist");
    expect(state.values).toMatchObject({
      positionName: "Assistant Professor",
      university: "Example University",
      type: ["Assistant Professor"],
    });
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

  it("redirects a successful public submission", async () => {
    vi.mocked(insertJobSubmission).mockResolvedValue({} as never);

    await submitJobAction(initialJobSubmissionActionState, validJobFormData());

    expect(redirect).toHaveBeenCalledWith("/dashboard/submissions");
    expect(insertApplication).not.toHaveBeenCalled();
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

function validJobFormData(): FormData {
  return makeFormData({
    positionName: "Assistant Professor",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    region: "North America",
  });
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

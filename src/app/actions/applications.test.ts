import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  moveApplicationStatusAction,
  trackPublicJobAction,
  trackPublicJobFromListingAction,
  updateTrackerTitlePreferenceAction,
  updateApplicationStatusAction,
} from "@/app/actions/applications";
import { requireUser } from "@/lib/auth";
import {
  ensureApplicationForPublicJob,
  moveApplicationStatus,
  updateApplicationStatus,
  updateTrackerTitlePreferenceForUser,
} from "@/lib/db/queries";

vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => ({
  ensureApplicationForPublicJob: vi.fn(),
  insertApplication: vi.fn(),
  moveApplicationStatus: vi.fn(),
  updateApplicationStatus: vi.fn(),
  updateTrackerTitlePreferenceForUser: vi.fn(),
}));

describe("trackPublicJobFromListingAction", () => {
  const applicationId = "f30fe818-5e87-47d9-a9f7-94be0e3b4274";
  const jobId = "550e8400-e29b-41d4-a716-446655440000";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-07T00:00:00.000Z",
      updatedAt: "2026-05-07T00:00:00.000Z",
    });
    vi.mocked(ensureApplicationForPublicJob).mockResolvedValue({
      id: applicationId,
      userId: "user_1",
      jobId,
      seasonSlug: "2026",
      seasonName: "2026-27 Job Market",
      externalTitle: "",
      externalOrganization: "",
      externalUrl: "",
      status: "saved",
      priority: "medium",
      deadline: "",
      notes: "",
      createdAt: "2026-05-07T00:00:00.000Z",
      updatedAt: "2026-05-07T00:00:00.000Z",
    });
  });

  it("returns the tracked application without refreshing the whole listing", async () => {
    const formData = new FormData();
    formData.set("jobId", jobId);
    formData.set("listingPath", "/seasons/2026");

    const result = await trackPublicJobFromListingAction(formData);

    expect(ensureApplicationForPublicJob).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_1", jobId }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker");
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(result).toEqual({ applicationId, seasonSlug: "2026" });
  });

  it("preserves the tracker redirect for tracking from a job detail page", async () => {
    const formData = new FormData();
    formData.set("jobId", jobId);

    await trackPublicJobAction(formData);

    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker");
    expect(redirect).toHaveBeenCalledWith(
      `/dashboard/tracker/${applicationId}?season=2026`,
    );
  });

  it("does not invalidate the shared homepage after tracking from it", async () => {
    const formData = new FormData();
    formData.set("jobId", jobId);
    formData.set("listingPath", "/");

    const result = await trackPublicJobFromListingAction(formData);

    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker");
    expect(revalidatePath).not.toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(result).toEqual({ applicationId, seasonSlug: "2026" });
  });
});

describe("moveApplicationStatusAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-07T00:00:00.000Z",
      updatedAt: "2026-05-07T00:00:00.000Z",
    });
  });

  it("moves an application status without redirecting", async () => {
    vi.mocked(moveApplicationStatus).mockResolvedValue();

    const result = await moveApplicationStatusAction("app_1", "applied");

    expect(result).toEqual({ ok: true });
    expect(moveApplicationStatus).toHaveBeenCalledWith({
      applicationId: "app_1",
      userId: "user_1",
      requestedStatus: "applied",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker/app_1");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker");
  });

  it("returns an error for invalid target statuses", async () => {
    const result = await moveApplicationStatusAction("app_1", "not_a_status" as never);

    expect(result).toEqual({ ok: false, message: "Invalid application status" });
    expect(moveApplicationStatus).not.toHaveBeenCalled();
  });

  it("returns persistence errors for optimistic UI rollback", async () => {
    vi.mocked(moveApplicationStatus).mockRejectedValue(new Error("Application not found"));

    const result = await moveApplicationStatusAction("app_1", "interview");

    expect(result).toEqual({ ok: false, message: "Application not found" });
  });

  it("hides unexpected persistence details behind a correlation reference", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(moveApplicationStatus).mockRejectedValue(
      new Error('duplicate key value violates unique constraint "applications_pkey"'),
    );

    const result = await moveApplicationStatusAction("app_1", "interview");

    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(/^Unable to move application status\. Reference: [0-9a-f-]+$/),
    });
    if (result.ok) {
      throw new Error("Expected the move to fail");
    }
    expect(result.message).not.toContain("duplicate key");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

describe("updateTrackerTitlePreferenceAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-07T00:00:00.000Z",
      updatedAt: "2026-05-07T00:00:00.000Z",
    });
    vi.mocked(updateTrackerTitlePreferenceForUser).mockResolvedValue();
  });

  it("saves the preference for only the authenticated user", async () => {
    const result = await updateTrackerTitlePreferenceAction("university");

    expect(result).toEqual({ ok: true });
    expect(updateTrackerTitlePreferenceForUser).toHaveBeenCalledWith(
      "user_1",
      "university",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/tracker");
  });

  it("rejects invalid preference values before persistence", async () => {
    const result = await updateTrackerTitlePreferenceAction("organization");

    expect(result).toEqual({
      ok: false,
      message: "Invalid tracker title preference",
    });
    expect(updateTrackerTitlePreferenceForUser).not.toHaveBeenCalled();
  });

  it("returns recoverable feedback when the session expires", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("You must sign in to continue"));

    const result = await updateTrackerTitlePreferenceAction("university");

    expect(result).toEqual({
      ok: false,
      message: "Your session expired. Sign in and try again.",
    });
    expect(updateTrackerTitlePreferenceForUser).not.toHaveBeenCalled();
  });

  it("hides unexpected persistence details behind a correlation reference", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(updateTrackerTitlePreferenceForUser).mockRejectedValue(
      new Error("database host detail"),
    );

    const result = await updateTrackerTitlePreferenceAction("university");

    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(
        /^Unable to save title preference\. Reference: [0-9a-f-]+$/,
      ),
    });
    if (result.ok) {
      throw new Error("Expected preference update to fail");
    }
    expect(result.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

describe("updateApplicationStatusAction", () => {
  const initialState = { status: "idle" as const, message: "" };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      role: "member",
      createdAt: "2026-05-07T00:00:00.000Z",
      updatedAt: "2026-05-07T00:00:00.000Z",
    });
  });

  it("returns recoverable validation feedback", async () => {
    const result = await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({ applicationId: "not-a-uuid", status: "invalid", note: "" }),
    );

    expect(result).toEqual({
      status: "error",
      message: "Check the application status and note, then try again.",
    });
  });

  it("returns a stable conflict message", async () => {
    vi.mocked(updateApplicationStatus).mockRejectedValue(
      new Error("Application changed before this update completed"),
    );

    const result = await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({
        applicationId: "550e8400-e29b-41d4-a716-446655440000",
        status: "interview",
        note: "",
      }),
    );

    expect(result).toEqual({
      status: "error",
      message: "Application changed before this update completed",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("appends a note without requesting the status from an unchanged dropdown", async () => {
    vi.mocked(updateApplicationStatus).mockResolvedValue();
    const applicationId = "550e8400-e29b-41d4-a716-446655440000";
    const expectedUpdatedAt = "2026-05-07T00:00:00.000Z";

    const result = await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({
        applicationId,
        status: "applied",
        observedStatus: "applied",
        expectedUpdatedAt,
        note: "Followed up with the hiring committee",
      }),
    );

    expect(result.status).toBe("success");
    expect(updateApplicationStatus).toHaveBeenCalledWith({
      applicationId,
      userId: "user_1",
      expectedUpdatedAt,
      note: "Followed up with the hiring committee",
    });
  });

  it("preserves an intentional backward correction with its observed version", async () => {
    vi.mocked(updateApplicationStatus).mockResolvedValue();
    const applicationId = "550e8400-e29b-41d4-a716-446655440000";
    const expectedUpdatedAt = "2026-05-07T00:00:00.000Z";

    await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({
        applicationId,
        status: "applied",
        observedStatus: "offer",
        expectedUpdatedAt,
        note: "Correcting the earlier update",
      }),
    );

    expect(updateApplicationStatus).toHaveBeenCalledWith({
      applicationId,
      userId: "user_1",
      requestedStatus: "applied",
      expectedUpdatedAt,
      note: "Correcting the earlier update",
    });
  });

  it.each(["observedStatus", "expectedUpdatedAt"])(
    "rejects an update missing %s instead of guessing its intent",
    async (field) => {
      const formData = makeStatusFormData({
        applicationId: "550e8400-e29b-41d4-a716-446655440000",
        status: "applied",
        note: "Follow-up note",
      });
      formData.delete(field);

      const result = await updateApplicationStatusAction(initialState, formData);

      expect(result.status).toBe("error");
      expect(updateApplicationStatus).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("hides unexpected update details behind a correlation reference", async () => {
    vi.mocked(updateApplicationStatus).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({
        applicationId: "550e8400-e29b-41d4-a716-446655440000",
        status: "interview",
        note: "",
      }),
    );

    expect(result.message).toMatch(/^Unable to update application\. Reference: [0-9a-f-]+$/);
    expect(result.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });

  it("returns success and revalidates the application", async () => {
    vi.mocked(updateApplicationStatus).mockResolvedValue();
    const applicationId = "550e8400-e29b-41d4-a716-446655440000";

    const result = await updateApplicationStatusAction(
      initialState,
      makeStatusFormData({ applicationId, status: "interview", note: "Prepared notes" }),
    );

    expect(result).toEqual({ status: "success", message: "Application updated." });
    expect(revalidatePath).toHaveBeenCalledWith(`/dashboard/tracker/${applicationId}`);
  });
});

function makeStatusFormData(values: {
  applicationId: string;
  status: string;
  note: string;
  observedStatus?: string;
  expectedUpdatedAt?: string;
}) {
  const formData = new FormData();
  formData.set("applicationId", values.applicationId);
  formData.set("status", values.status);
  formData.set("note", values.note);
  formData.set("observedStatus", values.observedStatus ?? "applied");
  formData.set("expectedUpdatedAt", values.expectedUpdatedAt ?? "2026-05-07T00:00:00.000Z");
  return formData;
}

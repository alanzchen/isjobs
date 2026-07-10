import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { moveApplicationStatusAction } from "@/app/actions/applications";
import { requireUser } from "@/lib/auth";
import { moveApplicationStatus } from "@/lib/db/queries";

vi.mock("next/cache", () => ({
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
}));

describe("moveApplicationStatusAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Test User",
      email: "test@example.edu",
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

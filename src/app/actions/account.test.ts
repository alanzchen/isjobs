import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateDisplayNameAction } from "@/app/actions/account";
import { getCurrentUser } from "@/lib/auth";
import { initialDisplayNameActionState } from "@/lib/auth-validation";
import { updateUserDisplayName } from "@/lib/db/queries";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({ updateUserDisplayName: vi.fn() }));

describe("account actions", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-15T12:00:00.000Z",
    updatedAt: "2026-07-15T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(updateUserDisplayName).mockResolvedValue();
  });

  it("normalizes and updates only the authenticated user's display name", async () => {
    await updateDisplayNameAction(
      initialDisplayNameActionState,
      makeFormData("  Maya Rao  "),
    );

    expect(updateUserDisplayName).toHaveBeenCalledWith(user.id, "Maya Rao");
    expect(redirect).toHaveBeenCalledWith(
      "/dashboard/settings?saved=profile#profile",
    );
  });

  it("returns a field error for an invalid display name", async () => {
    const state = await updateDisplayNameAction(
      initialDisplayNameActionState,
      makeFormData("M"),
    );

    expect(state).toMatchObject({
      status: "error",
      fieldError: "Display name must be at least 2 characters",
      value: "M",
    });
    expect(updateUserDisplayName).not.toHaveBeenCalled();
  });

  it("does not update a display name without an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const state = await updateDisplayNameAction(
      initialDisplayNameActionState,
      makeFormData("Maya Rao"),
    );

    expect(state.message).toBe("Sign in to update your display name.");
    expect(updateUserDisplayName).not.toHaveBeenCalled();
  });

  it("returns an operator reference without exposing storage details", async () => {
    vi.mocked(updateUserDisplayName).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const state = await updateDisplayNameAction(
      initialDisplayNameActionState,
      makeFormData("Maya Rao"),
    );

    expect(state.message).toMatch(
      /^Unable to update your display name\. Reference: [0-9a-f-]+$/,
    );
    expect(state.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

function makeFormData(name: string): FormData {
  const formData = new FormData();
  formData.set("name", name);
  return formData;
}

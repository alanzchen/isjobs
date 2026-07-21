import { revalidatePath, updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  grantSeasonModeratorAction,
  suspendAdminUserAction,
  updateAdminUserAction,
} from "@/app/actions/admin-users";
import { initialAdminUserActionState } from "@/lib/admin-user-management";
import { requireAdmin } from "@/lib/auth";
import {
  setSeasonModeratorGrantByAdmin,
  setUserSuspensionByAdmin,
  updateUserByAdmin,
} from "@/lib/db/queries";
import { publicSeasonsCacheTag } from "@/lib/public-cache-tags";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  revokeUserSessionsByAdmin: vi.fn(),
  setSeasonModeratorGrantByAdmin: vi.fn(),
  setUserSuspensionByAdmin: vi.fn(),
  updateUserByAdmin: vi.fn(),
}));

const actor = {
  id: "550e8400-e29b-41d4-a716-446655440001",
  name: "Admin",
  role: "admin" as const,
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};
const targetUserId = "550e8400-e29b-41d4-a716-446655440002";
const expectedUpdatedAt = "2026-07-15T12:00:00.000Z";

describe("admin user actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(actor);
  });

  it("validates editable account fields before authorization or persistence", async () => {
    const result = await updateAdminUserAction(initialAdminUserActionState, formData({
      targetUserId,
      expectedUpdatedAt,
      name: "A",
      role: "owner",
    }));

    expect(result.status).toBe("error");
    expect(result.fieldErrors).toMatchObject({
      name: expect.any(String),
      role: expect.any(String),
    });
    expect(requireAdmin).not.toHaveBeenCalled();
    expect(updateUserByAdmin).not.toHaveBeenCalled();
  });

  it("updates another account and refreshes its list and detail views", async () => {
    const result = await updateAdminUserAction(initialAdminUserActionState, formData({
      targetUserId,
      expectedUpdatedAt,
      name: "Maya Chen",
      role: "admin",
    }));

    expect(result).toEqual({ status: "success", message: "Account updated.", fieldErrors: {} });
    expect(updateUserByAdmin).toHaveBeenCalledWith({
      actorId: actor.id,
      targetUserId,
      expectedUpdatedAt,
      name: "Maya Chen",
      role: "admin",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/users");
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/users/${targetUserId}`);
    expect(updateTag).toHaveBeenCalledWith(publicSeasonsCacheTag);
  });

  it("returns stale-update guidance without leaking internal details", async () => {
    vi.mocked(setUserSuspensionByAdmin).mockRejectedValue(
      new Error("User account changed before this update completed. Refresh and try again."),
    );

    const result = await suspendAdminUserAction(initialAdminUserActionState, formData({
      targetUserId,
      expectedUpdatedAt,
    }));

    expect(result).toEqual({
      status: "error",
      message: "User account changed before this update completed. Refresh and try again.",
      fieldErrors: {},
    });
  });

  it("rechecks admin authorization before changing a season grant", async () => {
    const seasonId = "550e8400-e29b-41d4-a716-446655440003";

    await grantSeasonModeratorAction(initialAdminUserActionState, formData({
      targetUserId,
      seasonId,
    }));

    expect(requireAdmin).toHaveBeenCalledOnce();
    expect(setSeasonModeratorGrantByAdmin).toHaveBeenCalledWith({
      actorId: actor.id,
      targetUserId,
      seasonId,
      granted: true,
    });
    expect(updateTag).toHaveBeenCalledWith(publicSeasonsCacheTag);
  });

  it("hides unexpected persistence errors behind a correlation reference", async () => {
    vi.mocked(updateUserByAdmin).mockRejectedValue(new Error("private database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await updateAdminUserAction(initialAdminUserActionState, formData({
      targetUserId,
      expectedUpdatedAt,
      name: "Maya Chen",
      role: "member",
    }));

    expect(result.message).toMatch(/^Unable to update this account\. Reference: [0-9a-f-]+$/);
    expect(result.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

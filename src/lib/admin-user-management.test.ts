import { describe, expect, it } from "vitest";

import {
  adminUserUpdateSchema,
  buildAdminUserListHref,
  normalizeAdminUserFilters,
} from "@/lib/admin-user-management";

describe("admin user management", () => {
  it("normalizes searchable role and status filters", () => {
    const filters = normalizeAdminUserFilters({
      q: ["  maya.chen  ", "ignored"],
      role: "moderator",
      status: "suspended",
    });

    expect(filters).toEqual({
      q: "maya.chen",
      role: "moderator",
      status: "suspended",
    });
    expect(buildAdminUserListHref(filters, 3)).toBe(
      "/admin/users?q=maya.chen&role=moderator&status=suspended&page=3",
    );
  });

  it("drops unknown filters and bounds the query", () => {
    expect(normalizeAdminUserFilters({
      q: "x".repeat(250),
      role: "owner",
      status: "deleted",
    })).toEqual({ q: "x".repeat(200) });
  });

  it("validates editable fields and the optimistic concurrency version", () => {
    const result = adminUserUpdateSchema.safeParse({
      targetUserId: "550e8400-e29b-41d4-a716-446655440000",
      expectedUpdatedAt: "not-a-timestamp",
      name: "A",
      role: "owner",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining(["expectedUpdatedAt", "name", "role"]),
      );
    }
  });
});

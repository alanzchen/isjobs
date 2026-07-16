import { z } from "zod";

import { displayNameSchema } from "@/lib/auth-validation";
import { userRoles, type UserRole } from "@/lib/domain-values";
import { uuidSchema } from "@/lib/domain";
import type { SearchParamValue } from "@/lib/job-filter-utils";

export type AdminUserActionState = {
  status: "idle" | "error" | "success";
  message: string;
  fieldErrors: Partial<Record<"name" | "role", string>>;
};

export const initialAdminUserActionState: AdminUserActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
};

export const adminUserUpdateSchema = z.object({
  targetUserId: uuidSchema,
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  name: displayNameSchema,
  role: z.enum(userRoles),
});

export const adminUserVersionedActionSchema = z.object({
  targetUserId: uuidSchema,
  expectedUpdatedAt: z.string().datetime({ offset: true }),
});

export const adminUserTargetSchema = z.object({ targetUserId: uuidSchema });

export const adminSeasonGrantSchema = z.object({
  targetUserId: uuidSchema,
  seasonId: uuidSchema,
});

export type NormalizedAdminUserFilters = {
  q: string;
  role?: UserRole;
  status?: "active" | "suspended";
};

export function normalizeAdminUserFilters(params: {
  q?: SearchParamValue;
  role?: SearchParamValue;
  status?: SearchParamValue;
}): NormalizedAdminUserFilters {
  const q = firstParam(params.q).trim().slice(0, 200);
  const roleValue = firstParam(params.role);
  const statusValue = firstParam(params.status);
  return {
    q,
    ...(userRoles.includes(roleValue as UserRole) ? { role: roleValue as UserRole } : {}),
    ...(statusValue === "active" || statusValue === "suspended"
      ? { status: statusValue }
      : {}),
  };
}

export function buildAdminUserListHref(
  filters: NormalizedAdminUserFilters,
  page = 1,
): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.role) params.set("role", filters.role);
  if (filters.status) params.set("status", filters.status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/admin/users?${query}` : "/admin/users";
}

function firstParam(value: SearchParamValue): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

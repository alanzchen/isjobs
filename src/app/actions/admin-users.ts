"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath, updateTag } from "next/cache";

import {
  adminSeasonGrantSchema,
  adminUserTargetSchema,
  adminUserUpdateSchema,
  adminUserVersionedActionSchema,
  type AdminUserActionState,
} from "@/lib/admin-user-management";
import { requireAdmin } from "@/lib/auth";
import {
  revokeUserSessionsByAdmin,
  setSeasonModeratorGrantByAdmin,
  setUserSuspensionByAdmin,
  updateUserByAdmin,
} from "@/lib/db/queries";
import { publicSeasonsCacheTag } from "@/lib/public-cache-tags";

export async function updateAdminUserAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  const parsed = adminUserUpdateSchema.safeParse({
    targetUserId: formData.get("targetUserId"),
    expectedUpdatedAt: formData.get("expectedUpdatedAt"),
    name: formData.get("name"),
    role: formData.get("role"),
  });
  if (!parsed.success) {
    const fieldErrors: AdminUserActionState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === "name" || field === "role") && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      status: "error",
      message: "Check the highlighted fields and try again.",
      fieldErrors,
    };
  }

  return runAdminUserMutation(parsed.data.targetUserId, "Account updated.", async (actorId) => {
    await updateUserByAdmin({ actorId, ...parsed.data });
    updateTag(publicSeasonsCacheTag);
  });
}

export async function suspendAdminUserAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  return setSuspension(formData, true);
}

export async function reactivateAdminUserAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  return setSuspension(formData, false);
}

export async function revokeAdminUserSessionsAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  const parsed = adminUserTargetSchema.safeParse({ targetUserId: formData.get("targetUserId") });
  if (!parsed.success) return invalidRequestState();
  return runAdminUserMutation(parsed.data.targetUserId, "Browser sessions revoked.", async (actorId) => {
    await revokeUserSessionsByAdmin({ actorId, targetUserId: parsed.data.targetUserId });
  });
}

export async function grantSeasonModeratorAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  return setSeasonGrant(formData, true);
}

export async function revokeSeasonModeratorAction(
  _previousState: AdminUserActionState,
  formData: FormData,
): Promise<AdminUserActionState> {
  return setSeasonGrant(formData, false);
}

async function setSuspension(
  formData: FormData,
  suspended: boolean,
): Promise<AdminUserActionState> {
  const parsed = adminUserVersionedActionSchema.safeParse({
    targetUserId: formData.get("targetUserId"),
    expectedUpdatedAt: formData.get("expectedUpdatedAt"),
  });
  if (!parsed.success) return invalidRequestState();
  return runAdminUserMutation(
    parsed.data.targetUserId,
    suspended ? "Account suspended and active access revoked." : "Account reactivated.",
    async (actorId) => {
      await setUserSuspensionByAdmin({ actorId, suspended, ...parsed.data });
    },
  );
}

async function setSeasonGrant(
  formData: FormData,
  granted: boolean,
): Promise<AdminUserActionState> {
  const parsed = adminSeasonGrantSchema.safeParse({
    targetUserId: formData.get("targetUserId"),
    seasonId: formData.get("seasonId"),
  });
  if (!parsed.success) return invalidRequestState();
  return runAdminUserMutation(
    parsed.data.targetUserId,
    granted ? "Season moderator access granted." : "Season moderator access revoked.",
    async (actorId) => {
      await setSeasonModeratorGrantByAdmin({ actorId, granted, ...parsed.data });
      updateTag(publicSeasonsCacheTag);
    },
  );
}

async function runAdminUserMutation(
  targetUserId: string,
  successMessage: string,
  mutation: (actorId: string) => Promise<void>,
): Promise<AdminUserActionState> {
  try {
    const actor = await requireAdmin();
    await mutation(actor.id);
    revalidatePath("/admin/users");
    revalidatePath(`/admin/users/${targetUserId}`);
    return { status: "success", message: successMessage, fieldErrors: {} };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (isRecoverableAdminMessage(message)) {
      return { status: "error", message, fieldErrors: {} };
    }
    const reference = randomUUID();
    console.error("Unexpected admin user mutation failure", { reference, error });
    return {
      status: "error",
      message: `Unable to update this account. Reference: ${reference}`,
      fieldErrors: {},
    };
  }
}

function isRecoverableAdminMessage(message: string): boolean {
  return [
    "You do not have permission to manage user accounts",
    "User account was not found",
    "User account or season was not found",
    "You cannot change your own administrator role",
    "You cannot suspend your own administrator account",
    "User account changed before this update completed. Refresh and try again.",
    "At least one active administrator must remain",
  ].includes(message);
}

function invalidRequestState(): AdminUserActionState {
  return {
    status: "error",
    message: "This account request is invalid. Refresh and try again.",
    fieldErrors: {},
  };
}

"use server";

import { randomUUID } from "node:crypto";

import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth";
import { displayNameSchema, type DisplayNameActionState } from "@/lib/auth-validation";
import { updateUserDisplayName } from "@/lib/db/queries";

export async function updateDisplayNameAction(
  _previousState: DisplayNameActionState,
  formData: FormData,
): Promise<DisplayNameActionState> {
  const value = String(formData.get("name") ?? "");
  const user = await getCurrentUser();
  if (!user) {
    return {
      status: "error",
      message: "Sign in to update your display name.",
      fieldError: "",
      value,
    };
  }

  const parsed = displayNameSchema.safeParse(value);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted field and try again.",
      fieldError: parsed.error.issues[0]?.message ?? "Enter a valid display name.",
      value,
    };
  }

  try {
    await updateUserDisplayName(user.id, parsed.data);
  } catch (error) {
    const reference = randomUUID();
    console.error("Display name update failed", { reference, error });
    return {
      status: "error",
      message: `Unable to update your display name. Reference: ${reference}`,
      fieldError: "",
      value: parsed.data,
    };
  }

  redirect("/dashboard/settings?saved=profile#profile");
}

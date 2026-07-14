"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { approveAuthorizationRequest, denyAuthorizationRequest } from "@/lib/oauth";

export async function approveOAuthAction(formData: FormData): Promise<never> {
  const user = await requireUser();
  redirect(await approveAuthorizationRequest(user.id, authorizationFields(formData)));
}

export async function denyOAuthAction(formData: FormData): Promise<never> {
  await requireUser();
  redirect(await denyAuthorizationRequest(authorizationFields(formData)));
}

function authorizationFields(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    [
      "response_type",
      "client_id",
      "redirect_uri",
      "code_challenge",
      "code_challenge_method",
      "scope",
      "state",
      "resource",
    ].flatMap((key) => {
      const value = formData.get(key);
      return typeof value === "string" ? [[key, value] as const] : [];
    }),
  );
}

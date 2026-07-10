"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  authRateLimitKeys,
  authValidationErrorState,
  signInFormSchema,
  signUpFormSchema,
  type AuthActionState,
} from "@/lib/auth-validation";
import { registerWithPassword, signInWithPassword, signOut } from "@/lib/auth";
import { consumeAuthRateLimit } from "@/lib/db/queries";

const authRateLimit = 10;
const authRateLimitWindowSeconds = 15 * 60;

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  const parsed = signUpFormSchema.safeParse({
    ...values,
    password: String(formData.get("password") ?? ""),
    returnTo: String(formData.get("returnTo") ?? "/dashboard"),
  });
  if (!parsed.success) {
    return authValidationErrorState(parsed.error, values);
  }

  const limited = await isAuthRateLimited(parsed.data.email);
  if (limited) {
    return rateLimitedState(values);
  }

  try {
    await registerWithPassword(parsed.data);
  } catch (error) {
    console.error("Account registration failed", { error });
    return {
      status: "error",
      message: "Unable to create an account with those details",
      fieldErrors: {},
      values: { name: parsed.data.name, email: parsed.data.email },
    };
  }

  redirect(parsed.data.returnTo);
}

export async function signInAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = signInFormSchema.safeParse({
    email: values.email,
    password: String(formData.get("password") ?? ""),
    returnTo: String(formData.get("returnTo") ?? "/dashboard"),
  });
  if (!parsed.success) {
    return authValidationErrorState(parsed.error, values);
  }

  const limited = await isAuthRateLimited(parsed.data.email);
  if (limited) {
    return rateLimitedState(values);
  }

  try {
    await signInWithPassword(parsed.data.email, parsed.data.password);
  } catch (error) {
    console.error("Account sign-in failed", { error });
    return {
      status: "error",
      message: "Invalid email or password",
      fieldErrors: {},
      values: { email: parsed.data.email },
    };
  }

  redirect(parsed.data.returnTo);
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}

async function isAuthRateLimited(email: string): Promise<boolean> {
  try {
    const requestHeaders = await headers();
    const forwardedAddress = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    const clientAddress = forwardedAddress || requestHeaders.get("x-real-ip") || "unknown";
    const results = await Promise.all(
      authRateLimitKeys(email, clientAddress).map((key) =>
        consumeAuthRateLimit({
          key,
          limit: authRateLimit,
          windowSeconds: authRateLimitWindowSeconds,
        }),
      ),
    );
    return results.some((allowed) => !allowed);
  } catch (error) {
    console.error("Authentication rate limit check failed", { error });
    return true;
  }
}

function rateLimitedState(values: AuthActionState["values"]): AuthActionState {
  return {
    status: "error",
    message: "Too many attempts. Please wait 15 minutes and try again.",
    fieldErrors: {},
    values,
  };
}

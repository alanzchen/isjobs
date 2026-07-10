"use server";

import { randomUUID } from "node:crypto";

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

  const rateLimit = await checkAuthRateLimit(parsed.data.email);
  if (rateLimit.outcome === "unavailable") {
    return unavailableRateLimitState(values, rateLimit.reference);
  }
  if (rateLimit.outcome === "limited") {
    return rateLimitedState(values);
  }

  try {
    await registerWithPassword(parsed.data);
  } catch (error) {
    if (isExpectedAccountConflict(error)) {
      return {
        status: "error",
        message: "Unable to create an account with those details",
        fieldErrors: {},
        values: { name: parsed.data.name, email: parsed.data.email },
      };
    }
    const reference = randomUUID();
    console.error("Account registration failed", { reference, error });
    return {
      status: "error",
      message: `Unable to create an account. Reference: ${reference}`,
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

  const rateLimit = await checkAuthRateLimit(parsed.data.email);
  if (rateLimit.outcome === "unavailable") {
    return unavailableRateLimitState(values, rateLimit.reference);
  }
  if (rateLimit.outcome === "limited") {
    return rateLimitedState(values);
  }

  try {
    await signInWithPassword(parsed.data.email, parsed.data.password);
  } catch (error) {
    if (error instanceof Error && error.message === "Invalid email or password") {
      return {
        status: "error",
        message: "Invalid email or password",
        fieldErrors: {},
        values: { email: parsed.data.email },
      };
    }
    const reference = randomUUID();
    console.error("Account sign-in failed", { reference, error });
    return {
      status: "error",
      message: `Unable to sign in. Reference: ${reference}`,
      fieldErrors: {},
      values: { email: parsed.data.email },
    };
  }

  redirect(parsed.data.returnTo);
}

function isExpectedAccountConflict(error: unknown): boolean {
  return (
    (error instanceof Error && error.message === "An account with that email already exists") ||
    (typeof error === "object" && error !== null && "code" in error && error.code === "23505")
  );
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}

type AuthRateLimitCheck =
  | { outcome: "allowed" | "limited" }
  | { outcome: "unavailable"; reference: string };

async function checkAuthRateLimit(email: string): Promise<AuthRateLimitCheck> {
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
    return { outcome: results.some((allowed) => !allowed) ? "limited" : "allowed" };
  } catch (error) {
    const reference = randomUUID();
    console.error("Authentication rate limit check failed", { reference, error });
    return { outcome: "unavailable", reference };
  }
}

function unavailableRateLimitState(
  values: AuthActionState["values"],
  reference: string,
): AuthActionState {
  return {
    status: "error",
    message: `Unable to verify this request. Reference: ${reference}`,
    fieldErrors: {},
    values,
  };
}

function rateLimitedState(values: AuthActionState["values"]): AuthActionState {
  return {
    status: "error",
    message: "Too many attempts. Please wait 15 minutes and try again.",
    fieldErrors: {},
    values,
  };
}

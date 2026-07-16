"use server";

import { randomUUID } from "node:crypto";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  passwordAuthValidationErrorState,
  passwordResetFormSchema,
  passwordSignInFormSchema,
  passwordSignUpFormSchema,
  type PasswordAuthActionState,
} from "@/lib/auth-validation";
import { getCurrentUser, signOut } from "@/lib/auth";
import { clientAddressFromHeaders } from "@/lib/client-address";
import {
  authenticatePasswordAccount,
  PasswordAuthError,
  registerPasswordAccount,
  resetPasswordCredentialForAccount,
} from "@/lib/password-auth";

export async function resetPasswordAction(
  _previousState: PasswordAuthActionState,
  formData: FormData,
): Promise<PasswordAuthActionState> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      status: "error",
      message: "Sign in to reset your password.",
      fieldErrors: {},
      values: {},
    };
  }

  const parsed = passwordResetFormSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
  if (!parsed.success) {
    return passwordAuthValidationErrorState(parsed.error, {});
  }

  try {
    await resetPasswordCredentialForAccount(
      user.id,
      {
        currentPassword: parsed.data.currentPassword,
        password: parsed.data.password,
      },
      await requestClientAddress(),
    );
  } catch (error) {
    if (error instanceof PasswordAuthError) {
      return passwordAuthErrorState(error, {});
    }
    return unexpectedAuthErrorState("password-reset", error, {});
  }

  redirect("/dashboard/settings?saved=password#sign-in-methods");
}

export async function signUpWithPasswordAction(
  _previousState: PasswordAuthActionState,
  formData: FormData,
): Promise<PasswordAuthActionState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    username: String(formData.get("username") ?? ""),
  };
  const parsed = passwordSignUpFormSchema.safeParse({
    ...values,
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
    returnTo: String(formData.get("returnTo") ?? "/dashboard"),
  });
  if (!parsed.success) {
    return passwordAuthValidationErrorState(parsed.error, values);
  }

  try {
    await registerPasswordAccount(parsed.data, await requestClientAddress());
  } catch (error) {
    if (error instanceof PasswordAuthError) {
      return passwordAuthErrorState(error, {
        name: parsed.data.name,
        username: parsed.data.username,
      });
    }
    return unexpectedAuthErrorState("registration", error, {
      name: parsed.data.name,
      username: parsed.data.username,
    });
  }

  redirect(parsed.data.returnTo);
}

export async function signInWithPasswordAction(
  _previousState: PasswordAuthActionState,
  formData: FormData,
): Promise<PasswordAuthActionState> {
  const values = { username: String(formData.get("username") ?? "") };
  const parsed = passwordSignInFormSchema.safeParse({
    username: values.username,
    password: String(formData.get("password") ?? ""),
    returnTo: String(formData.get("returnTo") ?? "/dashboard"),
  });
  if (!parsed.success) {
    return passwordAuthValidationErrorState(parsed.error, values);
  }

  try {
    await authenticatePasswordAccount(
      parsed.data.username,
      parsed.data.password,
      await requestClientAddress(),
    );
  } catch (error) {
    if (error instanceof PasswordAuthError) {
      return passwordAuthErrorState(error, { username: parsed.data.username });
    }
    return unexpectedAuthErrorState("sign-in", error, {
      username: parsed.data.username,
    });
  }

  redirect(parsed.data.returnTo);
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}

async function requestClientAddress(): Promise<string> {
  return clientAddressFromHeaders(await headers());
}

function passwordAuthErrorState(
  error: PasswordAuthError,
  values: PasswordAuthActionState["values"],
): PasswordAuthActionState {
  return {
    status: "error",
    message: error.message,
    fieldErrors: {},
    values,
  };
}

function unexpectedAuthErrorState(
  operation: "registration" | "sign-in" | "password-reset",
  error: unknown,
  values: PasswordAuthActionState["values"],
): PasswordAuthActionState {
  const reference = randomUUID();
  const label = authOperationLabel(operation);
  const message = authOperationErrorMessage(operation);
  console.error(`${label} failed`, { reference, error });
  return {
    status: "error",
    message: `${message}. Reference: ${reference}`,
    fieldErrors: {},
    values,
  };
}

function authOperationLabel(
  operation: "registration" | "sign-in" | "password-reset",
): string {
  switch (operation) {
    case "registration":
      return "Account registration";
    case "sign-in":
      return "Account sign-in";
    case "password-reset":
      return "Password reset";
  }
}

function authOperationErrorMessage(
  operation: "registration" | "sign-in" | "password-reset",
): string {
  switch (operation) {
    case "registration":
      return "Unable to create an account";
    case "sign-in":
      return "Unable to sign in";
    case "password-reset":
      return "Unable to reset your password";
  }
}

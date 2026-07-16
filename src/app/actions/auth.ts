"use server";

import { randomUUID } from "node:crypto";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  passwordAuthValidationErrorState,
  passwordCredentialFormSchema,
  passwordSignInFormSchema,
  passwordSignUpFormSchema,
  type PasswordAuthActionState,
} from "@/lib/auth-validation";
import { getCurrentUser, signOut } from "@/lib/auth";
import { clientAddressFromHeaders } from "@/lib/client-address";
import {
  addPasswordCredentialToAccount,
  authenticatePasswordAccount,
  PasswordAuthError,
  registerPasswordAccount,
} from "@/lib/password-auth";

export async function addPasswordCredentialAction(
  _previousState: PasswordAuthActionState,
  formData: FormData,
): Promise<PasswordAuthActionState> {
  const values = { username: String(formData.get("username") ?? "") };
  const user = await getCurrentUser();
  if (!user) {
    return {
      status: "error",
      message: "Sign in to add a username and password.",
      fieldErrors: {},
      values,
    };
  }

  const parsed = passwordCredentialFormSchema.safeParse({
    username: values.username,
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
  if (!parsed.success) {
    return passwordAuthValidationErrorState(parsed.error, values);
  }

  try {
    await addPasswordCredentialToAccount(
      user.id,
      { username: parsed.data.username, password: parsed.data.password },
      await requestClientAddress(),
    );
  } catch (error) {
    if (error instanceof PasswordAuthError) {
      return passwordAuthErrorState(error, { username: parsed.data.username });
    }
    return unexpectedAuthErrorState("credential-addition", error, {
      username: parsed.data.username,
    });
  }

  redirect("/dashboard/settings?added=password#sign-in-methods");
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
  operation: "registration" | "sign-in" | "credential-addition",
  error: unknown,
  values: PasswordAuthActionState["values"],
): PasswordAuthActionState {
  const reference = randomUUID();
  const label =
    operation === "registration"
      ? "Account registration"
      : operation === "sign-in"
        ? "Account sign-in"
        : "Password credential addition";
  const message =
    operation === "registration"
      ? "Unable to create an account"
      : operation === "sign-in"
        ? "Unable to sign in"
        : "Unable to add a username and password";
  console.error(`${label} failed`, { reference, error });
  return {
    status: "error",
    message: `${message}. Reference: ${reference}`,
    fieldErrors: {},
    values,
  };
}

"use server";

import { redirect } from "next/navigation";

import { registerWithPassword, signInWithPassword, signOut } from "@/lib/auth";

export async function signUpAction(formData: FormData): Promise<void> {
  const name = String(formData.get("name") ?? "");
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  if (name.trim().length < 2 || password.length < 8) {
    redirect("/sign-up?error=invalid");
  }

  await registerWithPassword({ name, email, password });
  redirect("/dashboard");
}

export async function signInAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  await signInWithPassword(email, password);
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}

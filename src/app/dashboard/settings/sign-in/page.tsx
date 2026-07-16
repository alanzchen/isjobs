import type { Metadata } from "next";
import Link from "next/link";

import { resetPasswordAction } from "@/app/actions/auth";
import { SignInMethodsManager } from "@/components/sign-in-methods-manager";
import { requirePageUser } from "@/lib/auth";
import {
  getAccountCredentialSummary,
  listPasskeyCredentialsForUser,
} from "@/lib/db/queries";

export const metadata: Metadata = {
  title: "Sign-in methods",
  description: "Manage passkeys and password sign-in for your IS Jobs account.",
};

export default async function SignInMethodsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string; saved?: string }>;
}) {
  const user = await requirePageUser("/dashboard/settings/sign-in");
  const [summary, passkeys, params] = await Promise.all([
    getAccountCredentialSummary(user.id),
    listPasskeyCredentialsForUser(user.id),
    searchParams,
  ]);
  const statusMessage = signInStatusMessage(params);

  return (
    <div className="grid gap-6">
      <div>
        <Link
          href="/dashboard/settings"
          className="text-sm font-medium text-primary hover:underline"
        >
          Account settings
        </Link>
        <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">Sign-in methods</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage the verified ways to sign in to this account.
        </p>
      </div>

      {statusMessage ? (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
        >
          {statusMessage}
        </div>
      ) : null}

      <SignInMethodsManager
        passkeys={passkeys}
        passwordUsername={summary.passwordUsername}
        resetPasswordAction={resetPasswordAction}
      />
    </div>
  );
}

function signInStatusMessage({
  added,
  saved,
}: {
  added?: string;
  saved?: string;
}): string | null {
  if (saved === "password") {
    return "Password changed. Your other browser sessions were signed out.";
  }
  if (added === "passkey") {
    return "Passkey added. Your other browser sessions were signed out; this browser stayed signed in.";
  }
  if (added === "password") {
    return "Username and password added. Your other browser sessions were signed out; this browser stayed signed in.";
  }
  return null;
}

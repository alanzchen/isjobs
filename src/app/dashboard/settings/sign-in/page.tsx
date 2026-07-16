import type { Metadata } from "next";

import { addPasswordCredentialAction } from "@/app/actions/auth";
import { SignInMethodsManager } from "@/components/sign-in-methods-manager";
import { requirePageUser } from "@/lib/auth";
import { getAccountCredentialSummary } from "@/lib/db/queries";

export const metadata: Metadata = {
  title: "Sign-in methods",
  description: "Connect passkey and password sign-in to one IS Jobs account.",
};

export default async function SignInMethodsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ added?: string }>;
}) {
  const user = await requirePageUser("/dashboard/settings/sign-in");
  const [summary, { added }] = await Promise.all([
    getAccountCredentialSummary(user.id),
    searchParams,
  ]);
  const addedMessage =
    added === "passkey"
      ? "Passkey added. You can now use either connected method to open this account."
      : added === "password"
        ? "Username and password added. You can now use either connected method to open this account."
        : null;

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Sign-in methods</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add another way to sign in without creating a separate account.
        </p>
      </div>
      {addedMessage ? (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
        >
          {addedMessage}
        </div>
      ) : null}
      <SignInMethodsManager
        hasPasskey={summary.hasPasskey}
        passwordUsername={summary.passwordUsername}
        passwordAction={addPasswordCredentialAction}
      />
    </div>
  );
}

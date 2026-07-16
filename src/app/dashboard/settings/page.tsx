import type { Metadata } from "next";
import Link from "next/link";

import { updateDisplayNameAction } from "@/app/actions/account";
import { AccountProfileForm } from "@/components/account-profile-form";
import { ApiTokenManager } from "@/components/api-token-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import { getAccountCredentialSummary, listApiTokensForUser } from "@/lib/db/queries";

export const metadata: Metadata = {
  title: "Account settings",
  description: "Manage your IS Jobs profile, sign-in methods, and API access.",
};

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const user = await requirePageUser("/dashboard/settings");
  const [credentialSummary, tokens, params] = await Promise.all([
    getAccountCredentialSummary(user.id),
    listApiTokensForUser(user.id),
    searchParams,
  ]);
  const statusMessage = params.saved === "profile" ? "Display name updated." : null;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Account settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your public profile, review your sign-in methods, and connect tools.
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

      <nav
        aria-label="Account settings navigation"
        className="flex flex-wrap gap-x-5 gap-y-2 rounded-md border bg-card px-4 py-3 text-sm"
      >
        <a className="font-medium text-primary hover:underline" href="#profile">
          Profile
        </a>
        <a className="font-medium text-primary hover:underline" href="#sign-in-methods">
          Sign-in methods
        </a>
        <a className="font-medium text-primary hover:underline" href="#api-access">
          API access
        </a>
      </nav>

      <section id="profile" className="scroll-mt-6" aria-labelledby="profile-heading">
        <h2 id="profile-heading" className="text-xl font-semibold">
          Profile
        </h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Choose the name associated with your account and credited contributions.
        </p>
        <AccountProfileForm
          key={user.updatedAt}
          displayName={user.name}
          action={updateDisplayNameAction}
        />
      </section>

      <section
        id="sign-in-methods"
        className="scroll-mt-6 border-t pt-6"
        aria-labelledby="sign-in-methods-heading"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="sign-in-methods-heading" className="text-xl font-semibold">
              Sign-in methods
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Review the methods connected to this account. Manage passwords and passkeys on their
              dedicated settings page.
            </p>
          </div>
          <Button asChild variant="outline" className="w-full shrink-0 sm:w-auto">
            <Link href="/dashboard/settings/sign-in">Manage sign-in methods</Link>
          </Button>
        </div>

        <dl className="mt-3 divide-y rounded-md border bg-card">
          <div className="flex items-center justify-between gap-4 p-4">
            <dt>
              <span className="text-sm font-medium">Passkeys</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Device or password manager sign-in
              </span>
            </dt>
            <dd>
              <Badge variant={credentialSummary.hasPasskey ? "success" : "neutral"}>
                {credentialSummary.hasPasskey ? "Connected" : "Not connected"}
              </Badge>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 p-4">
            <dt>
              <span className="text-sm font-medium">Username and password</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {credentialSummary.passwordUsername
                  ? `Username: ${credentialSummary.passwordUsername}`
                  : "Password sign-in"}
              </span>
            </dt>
            <dd>
              <Badge variant={credentialSummary.passwordUsername ? "success" : "neutral"}>
                {credentialSummary.passwordUsername ? "Connected" : "Not connected"}
              </Badge>
            </dd>
          </div>
        </dl>
      </section>

      <section
        id="api-access"
        className="scroll-mt-6 border-t pt-6"
        aria-labelledby="api-access-heading"
      >
        <h2 id="api-access-heading" className="text-xl font-semibold">
          API access
        </h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Create scoped credentials and manage OAuth connections for API clients, scripts, and MCP
          integrations.
        </p>
        <ApiTokenManager initialTokens={tokens} />
      </section>
    </div>
  );
}

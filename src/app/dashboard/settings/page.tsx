import type { Metadata } from "next";
import Link from "next/link";

import { updateDisplayNameAction } from "@/app/actions/account";
import { AccountProfileForm } from "@/components/account-profile-form";
import { ApiTokenManager } from "@/components/api-token-manager";
import { requirePageUser } from "@/lib/auth";
import { listApiTokensForUser } from "@/lib/db/queries";

export const metadata: Metadata = {
  title: "Account settings",
  description: "Manage your IS Jobs profile and API access.",
};

export default async function AccountSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const user = await requirePageUser("/dashboard/settings");
  const [tokens, params] = await Promise.all([
    listApiTokensForUser(user.id),
    searchParams,
  ]);
  const statusMessage = params.saved === "profile" ? "Display name updated." : null;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Account settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your public profile and connected tools.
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
        <Link
          className="font-medium text-primary hover:underline"
          href="/dashboard/settings/sign-in"
        >
          Sign-in methods
        </Link>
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

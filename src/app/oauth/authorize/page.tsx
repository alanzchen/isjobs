import type { Metadata } from "next";
import { KeyRound, ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { approveOAuthAction, denyOAuthAction } from "@/app/actions/oauth";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import {
  authorizationErrorRedirect,
  OAuthError,
  validateAuthorizationRequest,
} from "@/lib/oauth";

export const metadata: Metadata = {
  title: "Authorize application",
  description: "Review an OAuth request for IS Jobs.",
};

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Authorization parameters and the signed-in user are request-scoped.
  await connection();
  return OAuthAuthorizeContent({ searchParams });
}

export async function OAuthAuthorizeContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parameters = await searchParams;
  let request: Awaited<ReturnType<typeof validateAuthorizationRequest>>;
  try {
    request = await validateAuthorizationRequest(parameters);
  } catch (error) {
    if (!(error instanceof OAuthError)) {
      throw error;
    }
    const errorRedirect = await authorizationErrorRedirect(parameters, error);
    if (errorRedirect) {
      redirect(errorRedirect);
    }
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
        <section className="rounded-md border bg-card p-5 sm:p-6">
          <h1 className="text-xl font-semibold">Invalid authorization request</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
        </section>
      </main>
    );
  }

  const returnTo = `/oauth/authorize?${toSearchParams(parameters)}`;
  const user = await requirePageUser(returnTo);

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-12 sm:px-6">
      <section className="rounded-md border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-full bg-primary/10 p-2 text-primary">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Authorize {request.client.clientName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Signed in as {user.name}. This application is requesting access to IS Jobs.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-md border bg-background p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Requested permissions
          </div>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            {request.scopes.map((scope) => (
              <li key={scope} className="rounded border px-3 py-2">
                <span className="font-medium text-foreground">{scope}</span>
                <span className="ml-2">{scopeDescription(scope)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 break-all text-xs text-muted-foreground">
            Resource: {request.resource}
          </p>
        </div>

        <p className="mt-4 text-sm text-muted-foreground">
          You can revoke this connection later from API access settings. The application never
          receives your sign-in credentials.
        </p>

        <form action={approveOAuthAction} className="mt-5 grid gap-2 sm:grid-cols-2">
          {Object.entries(parameters).flatMap(([name, value]) => {
            const first = Array.isArray(value) ? value[0] : value;
            return first === undefined ? [] : [<input key={name} type="hidden" name={name} value={first} />];
          })}
          <Button type="submit">Authorize</Button>
          <Button type="submit" variant="outline" formAction={denyOAuthAction}>
            Deny
          </Button>
        </form>
      </section>
    </main>
  );
}

function toSearchParams(parameters: Record<string, string | string[] | undefined>): string {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      result.append(key, item);
    }
  }
  return result.toString();
}

function scopeDescription(scope: string): string {
  switch (scope) {
    case "jobs:read":
      return "Search and read published jobs.";
    case "jobs:write":
      return "Submit jobs using your account.";
    case "jobs:suggest":
      return "Propose job corrections for moderator review without changing public listings.";
    case "jobs:edit":
      return "Edit or unpublish listings you submitted or have moderator authority for.";
    case "tracker:read":
      return "Read your private tracker.";
    case "tracker:write":
      return "Create, edit, and delete tracker data.";
    default:
      return "Access IS Jobs.";
  }
}

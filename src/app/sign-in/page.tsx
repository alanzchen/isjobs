import type { Metadata } from "next";

import { signInWithPasswordAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { safeReturnTo } from "@/lib/domain";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const rawReturnTo = (await searchParams).returnTo;
  const returnTo = safeReturnTo(Array.isArray(rawReturnTo) ? rawReturnTo[0] : rawReturnTo);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-md px-4 py-6 sm:py-10">
      <div className="rounded-md border bg-card p-4 sm:p-6">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to save jobs and manage your private application tracker. You’ll return to the
          page you were viewing.
        </p>
        <AuthForm
          mode="sign-in"
          passwordAction={signInWithPasswordAction}
          returnTo={returnTo}
        />
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";

import { signUpWithPasswordAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { safeReturnTo } from "@/lib/domain";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<SignUpFallback />}>
      <SignUpContent searchParams={searchParams} />
    </Suspense>
  );
}

export async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const rawReturnTo = (await searchParams).returnTo;
  const returnTo = safeReturnTo(Array.isArray(rawReturnTo) ? rawReturnTo[0] : rawReturnTo);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-md px-4 py-6 sm:py-10">
      <div className="rounded-md border bg-card p-4 sm:p-6">
        <h1 className="text-2xl font-semibold">Create account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A passkey is recommended, but you can start with either method and add the other later.
          Both methods open the same account and private tracker. There is no self-service account
          recovery or password reset.
        </p>
        <AuthForm
          mode="sign-up"
          passwordAction={signUpWithPasswordAction}
          returnTo={returnTo}
        />
      </div>
    </main>
  );
}

function SignUpFallback() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-md px-4 py-6 sm:py-10">
      <div className="rounded-md border bg-card p-4 sm:p-6">
        <h1 className="text-2xl font-semibold">Create account</h1>
        <p className="mt-2 text-sm text-muted-foreground">Loading account options…</p>
      </div>
    </main>
  );
}

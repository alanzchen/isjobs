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
          Every method opens the same account and private tracker. After signing in, you can change
          your password and manage up to 10 passkeys. Credential changes require fresh verification
          and sign out your other browser sessions while keeping this browser signed in. IS Jobs
          cannot recover a locked-out account by email.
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

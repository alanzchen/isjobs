"use client";

import { AlertCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-[50vh] max-w-2xl items-center px-4 py-10 sm:px-6"
    >
      <div role="alert" className="w-full rounded-md border bg-card p-5 sm:p-6">
        <AlertCircle aria-hidden="true" className="h-6 w-6 text-destructive" />
        <h1 className="mt-3 text-2xl font-semibold">We couldn’t load this page</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          The request did not complete. Try again; if the problem continues, contact the relevant
          season maintainer.
        </p>
        <Button type="button" className="mt-4" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}

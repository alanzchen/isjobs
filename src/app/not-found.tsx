import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-[50vh] max-w-2xl items-center px-4 py-10 sm:px-6"
    >
      <div className="w-full rounded-md border bg-card p-5 sm:p-6">
        <p className="text-sm font-medium text-primary">404</p>
        <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          This page may have moved, or the listing may no longer be public.
        </p>
        <Button asChild className="mt-4">
          <Link href="/jobs">Browse jobs</Link>
        </Button>
      </div>
    </main>
  );
}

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
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Use one of these indexes to find a current page:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li><Link className="font-medium text-primary hover:underline" href="/jobs">Browse jobs</Link></li>
          <li><Link className="font-medium text-primary hover:underline" href="/developers">Open the IS Jobs developer guide</Link></li>
          <li><a className="font-medium text-primary hover:underline" href="/sitemap.xml">Read the XML sitemap</a></li>
          <li><a className="font-medium text-primary hover:underline" href="/llms.txt">Read agent instructions</a></li>
        </ul>
        <Button asChild className="mt-4"><Link href="/">Return to IS Jobs</Link></Button>
      </div>
    </main>
  );
}

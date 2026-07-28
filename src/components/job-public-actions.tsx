import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  LogIn,
  Pencil,
} from "lucide-react";
import Link from "next/link";

import { trackPublicJobAction } from "@/app/actions/applications";
import { Button } from "@/components/ui/button";

export function JobMoreActions({
  originalUrl,
  editHref,
}: {
  originalUrl: string;
  editHref?: string;
}) {
  const actionClassName =
    "flex min-h-10 items-center gap-2 rounded-sm px-3 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <details className="group relative min-w-0 sm:hidden">
      <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        More actions
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <nav
        aria-label="More job actions"
        className="absolute right-0 z-20 mt-2 grid min-w-56 rounded-md border bg-card p-2 shadow-lg"
      >
        <a
          href={originalUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="View original posting (opens in a new tab)"
          className={actionClassName}
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
          View original posting
        </a>
        {editHref ? (
          <Link href={editHref} className={actionClassName}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            Edit listing
          </Link>
        ) : null}
      </nav>
    </details>
  );
}

export function JobTrackerButton({
  jobId,
  jobSlug,
  seasonSlug,
  trackedApplicationId,
  signedIn,
}: {
  jobId: string;
  jobSlug: string;
  seasonSlug: string;
  trackedApplicationId?: string;
  signedIn: boolean;
}) {
  if (trackedApplicationId) {
    return (
      <Button
        asChild
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:order-1 sm:min-h-10 sm:w-auto"
      >
        <Link
          href={`/dashboard/tracker/${trackedApplicationId}?season=${encodeURIComponent(seasonSlug)}`}
        >
          Open tracker <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        </Link>
      </Button>
    );
  }

  if (!signedIn) {
    return (
      <Button
        asChild
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:order-1 sm:min-h-10 sm:w-auto"
      >
        <Link href={`/sign-in?returnTo=${encodeURIComponent(`/jobs/${jobSlug}`)}`}>
          Sign in to track <LogIn aria-hidden="true" className="h-4 w-4" />
        </Link>
      </Button>
    );
  }

  return (
    <form action={trackPublicJobAction} className="min-w-0 sm:order-1">
      <input type="hidden" name="jobId" value={jobId} />
      <Button
        type="submit"
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:min-h-10 sm:w-auto"
      >
        Save to tracker <Bookmark aria-hidden="true" className="h-4 w-4" />
      </Button>
    </form>
  );
}

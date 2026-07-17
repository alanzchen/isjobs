import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { ActiveLink } from "@/components/active-link";
import { MobileSiteMenu } from "@/components/mobile-site-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import type { PublicUser } from "@/lib/db/types";

export function SiteHeader({
  user,
  currentSeasonSlug,
  showModeration = false,
}: {
  user?: PublicUser;
  currentSeasonSlug?: string;
  showModeration?: boolean;
}) {
  const currentJobsHref = currentSeasonSlug ? `/seasons/${currentSeasonSlug}` : "/jobs";
  const currentJobsLabel = currentSeasonSlug ? `${currentSeasonSlug} Jobs` : "Jobs";

  return (
    <header className="border-b bg-background/95">
      <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold">
          <BriefcaseBusiness className="h-4 w-4 text-primary" />
          IS Jobs
        </Link>
        <nav aria-label="Desktop" className="hidden min-w-0 flex-1 items-center justify-end gap-1 sm:flex">
          <ActiveLink
            href={currentJobsHref}
            className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            activeClassName="bg-accent text-foreground"
          >
            {currentJobsLabel}
          </ActiveLink>
          <ActiveLink
            href="/seasons"
            className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            activeClassName="bg-accent text-foreground"
            exact
          >
            Seasons
          </ActiveLink>
          <ActiveLink
            href="/docs"
            className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
            activeClassName="bg-accent text-foreground"
            exact
          >
            Docs
          </ActiveLink>
          {user ? (
            <>
              <ActiveLink
                href="/dashboard"
                className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                activeClassName="bg-accent text-foreground"
              >
                Dashboard
              </ActiveLink>
              <form action={signOutAction}>
                <Button variant="outline" size="sm" type="submit">
                  Sign out
                </Button>
              </form>
            </>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          <ThemeToggle />
        </nav>
        <MobileSiteMenu
          currentJobsHref={currentJobsHref}
          currentJobsLabel={currentJobsLabel}
          showModeration={showModeration}
          user={user}
        />
      </div>
    </header>
  );
}

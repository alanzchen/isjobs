import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { ActiveLink } from "@/components/active-link";
import { MobileSiteMenu } from "@/components/mobile-site-menu";
import {
  ModerationAttentionBadge,
  moderationAttentionLabel,
} from "@/components/moderation-attention-badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  SiteHeaderStateHydrator,
  SiteHeaderStateProvider,
  type SiteHeaderState,
} from "@/components/site-header-state";
import type { PublicUser } from "@/lib/db/types";

export function SiteHeader({
  user,
  currentSeasonSlug,
  moderationAttentionCount = 0,
  showModeration = false,
  desktopNavigation,
}: {
  user?: PublicUser;
  currentSeasonSlug?: string;
  moderationAttentionCount?: number;
  showModeration?: boolean;
  desktopNavigation?: React.ReactNode;
}) {
  const state = createSiteHeaderState({
    currentSeasonSlug,
    moderationAttentionCount,
    showModeration,
    user,
  });

  return (
    <SiteHeaderStateProvider initialState={state}>
      <header className="border-b bg-background/95">
        <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold">
            <BriefcaseBusiness className="h-4 w-4 text-primary" />
            IS Jobs
          </Link>
          <nav
            aria-label="Desktop"
            className="hidden min-w-0 flex-1 items-center justify-end gap-1 md:flex"
          >
            {desktopNavigation ?? <DesktopSiteHeaderNavigation {...state} />}
          </nav>
          <MobileSiteMenu />
        </div>
      </header>
    </SiteHeaderStateProvider>
  );
}

export function SiteHeaderRequestContent({
  user,
  currentSeasonSlug,
  moderationAttentionCount = 0,
  showModeration = false,
}: {
  user?: PublicUser;
  currentSeasonSlug?: string;
  moderationAttentionCount?: number;
  showModeration?: boolean;
}) {
  const state = createSiteHeaderState({
    currentSeasonSlug,
    moderationAttentionCount,
    showModeration,
    user,
  });
  return (
    <>
      <SiteHeaderStateHydrator state={state} />
      <DesktopSiteHeaderNavigation {...state} />
    </>
  );
}

export function DesktopSiteHeaderNavigation({
  currentJobsHref = "/jobs",
  currentJobsLabel = "Jobs",
  moderationAttentionCount = 0,
  showModeration = false,
  user,
}: Partial<SiteHeaderState>) {
  const canShowModeration =
    showModeration || user?.role === "moderator" || user?.role === "admin";

  return (
    <>
      <ActiveLink
        href={currentJobsHref}
        className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        activeClassName="bg-accent text-foreground"
      >
        {currentJobsLabel}
      </ActiveLink>
      <ActiveLink
        href="/universities"
        className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
        activeClassName="bg-accent text-foreground"
      >
        Universities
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
          {canShowModeration ? (
            <ActiveLink
              href="/moderation/jobs"
              ariaLabel={moderationAttentionLabel(
                "Mod",
                moderationAttentionCount,
              )}
              className="inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
              activeClassName="bg-accent text-foreground"
            >
              Mod
              <ModerationAttentionBadge
                count={moderationAttentionCount}
                className="h-4 min-w-4 px-1 text-[10px]"
              />
            </ActiveLink>
          ) : null}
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
    </>
  );
}

export function PublicDesktopSiteHeaderNavigation() {
  const linkClassName =
    "inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground";
  return (
    <>
      <Link href="/jobs" className={linkClassName}>Jobs</Link>
      <Link href="/universities" className={linkClassName}>Universities</Link>
      <Link href="/seasons" className={linkClassName}>Seasons</Link>
      <Link href="/docs" className={linkClassName}>Docs</Link>
      <Button asChild variant="outline" size="sm">
        <Link href="/sign-in">Sign in</Link>
      </Button>
      <ThemeToggle />
    </>
  );
}

function createSiteHeaderState({
  currentSeasonSlug,
  moderationAttentionCount = 0,
  showModeration = false,
  user,
}: {
  currentSeasonSlug?: string;
  moderationAttentionCount?: number;
  showModeration?: boolean;
  user?: PublicUser;
}): SiteHeaderState {
  return {
    currentJobsHref: currentSeasonSlug ? `/seasons/${currentSeasonSlug}` : "/jobs",
    currentJobsLabel: currentSeasonSlug ? `${currentSeasonSlug} Jobs` : "Jobs",
    moderationAttentionCount,
    showModeration,
    user,
  };
}

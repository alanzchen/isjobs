import type { Metadata } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  PublicDesktopSiteHeaderNavigation,
  SiteHeader,
  SiteHeaderRequestContent,
} from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { getCurrentUser } from "@/lib/auth";
import {
  getModerationAttentionCounts,
  userHasSeasonModeratorGrant,
} from "@/lib/db/queries";
import { canModerateJobs } from "@/lib/domain";
import { getPublicCurrentSeason } from "@/lib/public-data";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "IS Jobs",
    template: "%s | IS Jobs",
  },
  description:
    "A public database for Information Systems job postings with private job market tracking.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <a
          href="#main-content"
          className="fixed left-3 top-3 z-[100] -translate-y-20 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-lg transition-transform focus:translate-y-0"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <div className="flex min-h-screen flex-col">
            <SiteHeader
              desktopNavigation={(
                <Suspense fallback={<PublicDesktopSiteHeaderNavigation />}>
                  <RequestSiteHeader />
                </Suspense>
              )}
            />
            <div className="flex-1">{children}</div>
            <footer className="border-t bg-muted/25">
              <div className="mx-auto grid max-w-7xl gap-2 px-4 py-5 text-xs leading-5 text-muted-foreground sm:px-6">
                <p>
                  Private tracker data is visible only to your account. Public listings are
                  community-maintained; verify deadlines and requirements with the employer.
                </p>
                <p>
                  For corrections, contact the maintainer listed for the relevant{" "}
                  <Link href="/seasons" className="font-medium text-primary hover:underline">
                    season
                  </Link>
                  .
                </p>
              </div>
            </footer>
          </div>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}

export async function RequestSiteHeader() {
  // Keep request identity out of the static shell, then overlap independent
  // session and public-navigation reads without touching the database at build time.
  await connection();
  const userPromise = getCurrentUser();
  const currentSeasonPromise = getPublicCurrentSeason();
  const user = await userPromise;
  const showModerationPromise = user
    ? canModerateJobs(user.role)
      ? Promise.resolve(true)
      : userHasSeasonModeratorGrant(user.id)
    : Promise.resolve(false);
  const attentionCountsPromise = showModerationPromise.then(
    (showModeration) =>
      showModeration && user
        ? getModerationAttentionCounts(user)
        : { pendingJobs: 0, pendingSuggestions: 0 },
  );
  const [currentSeason, showModeration, attentionCounts] = await Promise.all([
    currentSeasonPromise,
    showModerationPromise,
    attentionCountsPromise,
  ]);
  return (
    <SiteHeaderRequestContent
      user={user}
      currentSeasonSlug={currentSeason?.slug}
      moderationAttentionCount={
        attentionCounts.pendingJobs + attentionCounts.pendingSuggestions
      }
      showModeration={showModeration}
    />
  );
}

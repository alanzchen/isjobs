import type { Metadata } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { BriefcaseBusiness } from "lucide-react";
import { Suspense } from "react";

import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { getCurrentUser } from "@/lib/auth";
import { userHasSeasonModeratorGrant } from "@/lib/db/queries";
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
            <Suspense fallback={<StaticSiteHeaderFallback />}>
              <RequestSiteHeader />
            </Suspense>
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
  // Read the request cookie first so prerendering stops before any public
  // database work begins during an environment-less production build.
  const user = await getCurrentUser();
  const currentSeasonPromise = getPublicCurrentSeason();
  const showModeration = user
    ? canModerateJobs(user.role) || (await userHasSeasonModeratorGrant(user.id))
    : false;
  const currentSeason = await currentSeasonPromise;
  return (
    <SiteHeader
      user={user}
      currentSeasonSlug={currentSeason?.slug}
      showModeration={showModeration}
    />
  );
}

function StaticSiteHeaderFallback() {
  return (
    <header className="border-b bg-background/95">
      <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold">
          <BriefcaseBusiness className="h-4 w-4 text-primary" />
          IS Jobs
        </Link>
        <nav aria-label="Public" className="flex items-center justify-end gap-3 text-xs font-medium">
          <Link href="/jobs" className="hover:text-primary">Jobs</Link>
          <Link href="/seasons" className="hover:text-primary">Seasons</Link>
          <Link href="/docs" className="hidden hover:text-primary sm:inline">Docs</Link>
          <Link href="/sign-in" className="rounded-md border px-2.5 py-1.5">Sign in</Link>
        </nav>
      </div>
    </header>
  );
}

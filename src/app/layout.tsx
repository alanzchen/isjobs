import type { Metadata } from "next";
import Link from "next/link";
import Script from "next/script";
import { connection } from "next/server";
import { Suspense } from "react";

import { JackyLiangMemorialBanner } from "@/components/jacky-liang-memorial-banner";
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
import { getAppUrl } from "@/lib/app-url";
import { getPublicCurrentSeason } from "@/lib/public-data";
import { getSiteStructuredData, serializeStructuredData } from "@/lib/site-metadata";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(getAppUrl()),
  applicationName: "IS Jobs",
  title: {
    default: "IS Jobs",
    template: "%s | IS Jobs",
  },
  description:
    "A public database for Information Systems job postings with private job market tracking.",
  openGraph: {
    type: "website",
    siteName: "IS Jobs",
    title: "IS Jobs",
    description:
      "Search community-maintained academic Information Systems job postings and track applications privately.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "IS Jobs" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "IS Jobs",
    description:
      "Search community-maintained academic Information Systems job postings and track applications privately.",
    images: ["/opengraph-image"],
  },
};

// Temporary site-wide mourning styling; the memorial banner stays after this date.
const memorialGrayscaleUntil = "2026-12-10T15:00:00Z";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Script id="memorial-grayscale" strategy="beforeInteractive">
          {`(() => {
            const deadline = Date.parse(${JSON.stringify(memorialGrayscaleUntil)});
            const sync = () => {
              const remaining = deadline - Date.now();
              document.documentElement.toggleAttribute("data-memorial-grayscale", remaining > 0);
              if (remaining > 0) window.setTimeout(sync, Math.min(remaining, 2147483647));
            };
            sync();
          })();`}
        </Script>
        <Script
          id="is-jobs-structured-data"
          type="application/ld+json"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: serializeStructuredData(getSiteStructuredData()),
          }}
        />
        <a
          href="#main-content"
          className="fixed left-3 top-3 z-[100] -translate-y-20 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-lg transition-transform focus:translate-y-0"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <div className="flex min-h-screen flex-col">
            <JackyLiangMemorialBanner />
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
                <nav aria-label="Project information" className="flex flex-wrap gap-x-4 gap-y-1">
                  <Link href="/about" className="font-medium hover:text-foreground hover:underline">
                    About
                  </Link>
                  <Link href="/contact" className="font-medium hover:text-foreground hover:underline">
                    Contact
                  </Link>
                  <Link href="/privacy" className="font-medium hover:text-foreground hover:underline">
                    Privacy
                  </Link>
                  <Link href="/developers" className="font-medium hover:text-foreground hover:underline">
                    Developers
                  </Link>
                  <a href="/openapi.json" className="font-medium hover:text-foreground hover:underline">
                    OpenAPI
                  </a>
                </nav>
              </div>
            </footer>
          </div>
        </ThemeProvider>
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

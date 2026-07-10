import type { Metadata } from "next";
import Link from "next/link";

import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";
import { getCurrentUser } from "@/lib/auth";
import { getCurrentSeason } from "@/lib/db/queries";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "IS Jobs",
    template: "%s | IS Jobs",
  },
  description:
    "A public database for Information Systems job postings with private job market tracking.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [user, currentSeason] = await Promise.all([getCurrentUser(), getCurrentSeason()]);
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
            <SiteHeader user={user} currentSeasonSlug={currentSeason?.slug} />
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
      </body>
    </html>
  );
}

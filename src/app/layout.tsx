import type { Metadata } from "next";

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
        <ThemeProvider>
          <SiteHeader user={user} currentSeasonSlug={currentSeason?.slug} />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}

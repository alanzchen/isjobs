import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight } from "lucide-react";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicSeasons,
} from "@/lib/public-data";
import { resolveCurrentSeason } from "@/lib/seasons";

export const metadata: Metadata = {
  title: "Seasons",
  description: "Browse current and archived Information Systems job-market seasons.",
};

export default function SeasonsPage() {
  return (
    <Suspense fallback={<SeasonsPageFallback />}>
      <SeasonsPageContent />
    </Suspense>
  );
}

export async function SeasonsPageContent() {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  await connection();
  const seasons = await listPublicSeasons();
  const currentSeason = resolveCurrentSeason(seasons);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="border-b pb-5">
        <h1 className="text-2xl font-semibold sm:text-3xl">Job market seasons</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Browse each academic hiring year as its own public IS Jobs database.
        </p>
      </div>
      <div className="divide-y">
        {seasons.map((season) => (
          <div key={season.id} className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold">{season.name}</h2>
                {currentSeason?.id === season.id ? (
                  <span className="rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                    Current
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {season.startsOn} to {season.endsOn}
              </p>
              {season.maintainers.length > 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Maintainers: {season.maintainers.map((maintainer) => maintainer.name).join(", ")}
                </p>
              ) : null}
            </div>
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href={`/seasons/${season.slug}`}>
                Open database <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        ))}
        {seasons.length === 0 ? (
          <div className="py-10 text-sm text-muted-foreground">No seasons have been created yet.</div>
        ) : null}
      </div>
    </main>
  );
}

function SeasonsPageFallback() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="border-b pb-5">
        <h1 className="text-2xl font-semibold sm:text-3xl">Job market seasons</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Browse each academic hiring year as its own public IS Jobs database.
        </p>
      </div>
      <p className="py-6 text-sm text-muted-foreground">Loading seasons…</p>
    </main>
  );
}

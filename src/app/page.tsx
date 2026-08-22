import type { Metadata } from "next";
import Link from "next/link";
import { Archive, ArrowRight } from "lucide-react";
import { Suspense } from "react";

import { JobTable } from "@/components/job-table";
import { Button } from "@/components/ui/button";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicHomepageJobs,
  listPublicSeasons,
  resolvePublicCurrentSeason,
} from "@/lib/public-data";
import { privateJobsDefaultSort } from "@/lib/job-sort";
import { formatSeasonLabel } from "@/lib/seasons";

export const metadata: Metadata = {
  title: { absolute: "IS Jobs" },
  description: "Search community-maintained Information Systems jobs and track applications privately.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    title: "IS Jobs — Academic Information Systems jobs",
    description:
      "Search community-maintained academic Information Systems jobs and track applications privately.",
  },
};

export default function HomePage() {
  return (
    <Suspense fallback={<HomePageFallback />}>
      <HomePageContent />
    </Suspense>
  );
}

export async function HomePageContent() {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  const seasons = await listPublicSeasons();
  const currentSeason = resolvePublicCurrentSeason(seasons);
  const jobs = await listPublicHomepageJobs(currentSeason?.slug);
  const currentSeasonPath = currentSeason ? `/seasons/${currentSeason.slug}` : "/seasons";

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <section className="border-b pb-6 sm:pb-7">
        <div className="max-w-4xl">
          <p className="text-sm font-medium text-primary">Information Systems job market</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-foreground sm:text-5xl">
            IS Jobs
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
            Search the community-maintained season database, submit new openings, and manage your own
            job-market process without cloning a spreadsheet.
          </p>
          {currentSeason?.maintainers.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Maintained by {currentSeason.maintainers.map((maintainer) => maintainer.name).join(", ")}.
            </p>
          ) : null}
          <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
            <Button asChild className="w-full sm:w-auto">
              <Link href={currentSeasonPath}>
                Browse current season <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href="/jobs/new">Submit a job</Link>
            </Button>
            <Button asChild variant="ghost" className="w-full sm:w-auto">
              <Link href="/seasons">
                <Archive className="h-4 w-4" />
                Season archive
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <AgentReadyIntroduction />

      <section className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 sm:mt-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
        <div className="min-w-0">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Recently added</h2>
              <p className="text-sm text-muted-foreground">
                The latest current-season listings added to IS Jobs.
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href={currentSeasonPath}>View all</Link>
            </Button>
          </div>
          <JobTable
            jobs={jobs}
            caption="Recently added openings"
            emptyState={{ title: "No current-season openings yet." }}
            personalizeActions
            sort={privateJobsDefaultSort}
          />
        </div>
        <aside className="border-t pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <h2 className="text-sm font-semibold uppercase text-muted-foreground">Seasons</h2>
          <div className="mt-3 grid gap-2">
            {seasons.slice(0, 5).map((season) => {
              const seasonLabel = formatSeasonLabel(season.slug);
              const isCurrentSeason = currentSeason?.id === season.id;

              return (
                <Link
                  key={season.id}
                  href={`/seasons/${season.slug}`}
                  aria-label={isCurrentSeason ? `${seasonLabel}, current season` : seasonLabel}
                  className={`flex items-center rounded-md border px-3 py-2 text-sm ${
                    isCurrentSeason
                      ? "border-primary/50 bg-primary/10 font-medium text-primary hover:bg-primary/20"
                      : "hover:bg-accent"
                  }`}
                >
                  <span>{seasonLabel}</span>
                </Link>
              );
            })}
          </div>
        </aside>
      </section>
    </main>
  );
}

export function HomePageFallback() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-[calc(100dvh-3.75rem)] max-w-7xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <section className="border-b pb-6 sm:pb-7">
        <p className="text-sm font-medium text-primary">Information Systems job market</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-normal text-foreground sm:text-5xl">
          IS Jobs
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
          Search community-maintained Information Systems openings and manage your job-market process.
        </p>
        <div className="mt-5 grid gap-2 sm:flex sm:flex-wrap">
          <Button asChild className="w-full sm:w-auto">
            <Link href="/jobs">Browse jobs <ArrowRight className="h-4 w-4" /></Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/jobs/new">Submit a job</Link>
          </Button>
        </div>
      </section>
      <AgentReadyIntroduction />
      <p className="mt-6 text-sm text-muted-foreground">Loading recently added openings…</p>
    </main>
  );
}

function AgentReadyIntroduction() {
  return (
    <section aria-labelledby="how-is-jobs-helps" className="border-b py-6 sm:py-7">
      <div className="max-w-3xl">
        <h2 id="how-is-jobs-helps" className="text-xl font-semibold sm:text-2xl">
          A public database and a private workflow
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          IS Jobs keeps public academic Information Systems openings easy to find while giving
          candidates an optional private place to organize applications. Employer postings remain
          the authoritative source for qualifications, deadlines, and application instructions.
        </p>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        <article className="rounded-md border bg-card p-4">
          <h3 className="font-semibold">Search public jobs</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Browse current and historical hiring seasons, filter structured listings, and follow
            every record back to the institution’s original job posting. No account is required.
          </p>
        </article>
        <article className="rounded-md border bg-card p-4">
          <h3 className="font-semibold">Contribute reliable listings</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Share a missing opening with the community or propose an evidence-backed correction.
            Automated suggestions wait for human moderation and never edit a job by themselves.
          </p>
        </article>
        <article className="rounded-md border bg-card p-4">
          <h3 className="font-semibold">Track applications privately</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            A free account can save searches, stages, deadlines, notes, and history. Private tracker
            details stay separate from the public jobs database and its developer APIs.
          </p>
        </article>
      </div>
    </section>
  );
}

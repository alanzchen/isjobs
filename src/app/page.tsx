import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Archive, ArrowRight } from "lucide-react";
import { Suspense } from "react";

import { JobTable } from "@/components/job-table";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import {
  listPublicJobEditAccessForUser,
  listTrackedPublicApplicationsForUser,
} from "@/lib/db/queries";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicHomepageJobs,
  listPublicSeasons,
} from "@/lib/public-data";
import { privateJobsDefaultSort } from "@/lib/job-sort";
import type { PublicJobRecord } from "@/lib/public-records";
import { formatSeasonLabel, resolveCurrentSeason } from "@/lib/seasons";

export const metadata: Metadata = {
  title: { absolute: "IS Jobs" },
  description: "Search community-maintained Information Systems jobs and track applications privately.",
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
  await connection();
  const [jobs, seasons] = await Promise.all([
    listPublicHomepageJobs(),
    listPublicSeasons(),
  ]);
  const currentSeason = resolveCurrentSeason(seasons);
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
          <Suspense
            fallback={(
              <JobTable
                jobs={jobs}
                caption="Recently added openings"
                emptyState={{ title: "No current-season openings yet." }}
                sort={privateJobsDefaultSort}
              />
            )}
          >
            <PersonalizedRecentJobs jobs={jobs} />
          </Suspense>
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

function HomePageFallback() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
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
      <p className="mt-6 text-sm text-muted-foreground">Loading recently added openings…</p>
    </main>
  );
}

async function PersonalizedRecentJobs({ jobs }: { jobs: PublicJobRecord[] }) {
  const currentUser = await getCurrentUser();
  const [trackedApplications, editAccess] = currentUser
    ? await Promise.all([
        listTrackedPublicApplicationsForUser(
          currentUser.id,
          jobs.map((job) => job.id),
        ),
        listPublicJobEditAccessForUser(
          currentUser.id,
          jobs.map((job) => job.id),
        ),
      ])
    : [[], []];
  return (
    <JobTable
      jobs={jobs}
      currentUser={currentUser}
      editAccess={editAccess}
      trackedApplications={trackedApplications}
      caption="Recently added openings"
      emptyState={{ title: "No current-season openings yet." }}
      sort={privateJobsDefaultSort}
    />
  );
}

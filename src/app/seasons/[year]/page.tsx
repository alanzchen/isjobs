import type { Metadata } from "next";
import { Download, FileJson } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { cache } from "react";

import { JobFilters } from "@/components/job-filters";
import { JobPagination } from "@/components/job-pagination";
import { JobTable } from "@/components/job-table";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import {
  getSeasonBySlug,
  listPublishedJobsPageForSeason,
  listSavedJobFiltersForUser,
  listTrackedPublicApplicationsForUser,
  publicJobsPageSize,
} from "@/lib/db/queries";
import {
  normalizeJobFilters,
  normalizeJobPage,
  type SearchParamValue,
} from "@/lib/job-filter-utils";
import { getPublicSeasonArchiveNote } from "@/lib/seasons";

export const dynamic = "force-dynamic";
const getSeason = cache(getSeasonBySlug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year } = await params;
  const season = await getSeason(year);
  if (!season) {
    return { title: "Season not found" };
  }
  return {
    title: season.name,
    description: `Browse community-maintained Information Systems openings for ${season.name}.`,
  };
}

export default async function SeasonPage({
  params,
  searchParams,
}: {
  params: Promise<{ year: string }>;
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const [{ year }, rawSearchParams] = await Promise.all([params, searchParams]);
  const season = await getSeason(year);
  if (!season) {
    notFound();
  }

  const filters = normalizeJobFilters(rawSearchParams);
  const page = normalizeJobPage(rawSearchParams.page);
  const archiveNote = getPublicSeasonArchiveNote(season);
  const [{ jobs, totalCount }, currentUser] = await Promise.all([
    listPublishedJobsPageForSeason(season.slug, filters, page),
    getCurrentUser(),
  ]);
  if (page > 1 && jobs.length === 0) {
    notFound();
  }
  const [trackedApplications, savedFilters] = currentUser
    ? await Promise.all([
        listTrackedPublicApplicationsForUser(currentUser.id),
        listSavedJobFiltersForUser(currentUser.id),
      ])
    : [[], []];
  const basePath = `/seasons/${season.slug}`;
  const firstResult = jobs.length > 0 ? (page - 1) * publicJobsPageSize + 1 : 0;
  const lastResult = firstResult + jobs.length - 1;
  const hasActiveFilters = Boolean(filters.q || filters.types.length || filters.regions.length);
  const resultSummary = jobs.length === 0
    ? hasActiveFilters
      ? "No openings match your filters."
      : "No public openings for this season."
    : hasActiveFilters
      ? `Showing ${firstResult}–${lastResult} of ${totalCount} openings matching your filters.`
      : `Showing ${firstResult}–${lastResult} of ${totalCount} public openings for this season.`;
  const emptyState = hasActiveFilters
    ? {
        title: "No openings match your filters.",
        guidance: "Try removing one or more filters to broaden your search.",
        action: { label: "Clear all filters", href: basePath },
      }
    : { title: "No public openings for this season." };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-4 flex flex-col gap-3 border-b pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold sm:text-3xl">{season.name}</h1>
          </div>
          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="mt-1 text-sm text-muted-foreground"
          >
            {resultSummary}
          </p>
          <MaintainerLine seasonName={season.name} maintainers={season.maintainers} />
          {season.description ? (
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{season.description}</p>
          ) : null}
          {archiveNote ? (
            <p className="mt-2 max-w-3xl text-xs leading-5 text-muted-foreground">{archiveNote}</p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
            <a href={`/api/seasons/${season.slug}/jobs.csv`}>
              <Download className="h-4 w-4" />
              CSV
            </a>
          </Button>
          <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
            <a href={`/api/seasons/${season.slug}/jobs`}>
              <FileJson className="h-4 w-4" />
              JSON
            </a>
          </Button>
          <Button asChild size="sm" className="col-span-2 w-full sm:col-auto sm:w-auto">
            <Link href="/dashboard/jobs/new">Submit a job</Link>
          </Button>
        </div>
      </div>
      <JobFilters
        q={filters.q}
        types={filters.types}
        regions={filters.regions}
        savedFilters={savedFilters}
        canSave={Boolean(currentUser)}
        basePath={basePath}
      />
      <div className="mt-4">
        <JobTable
          jobs={jobs}
          currentUser={currentUser}
          trackedApplications={trackedApplications}
          caption={`${season.name} openings`}
          emptyState={emptyState}
        />
        <JobPagination
          basePath={basePath}
          filters={filters}
          currentPage={page}
          totalCount={totalCount}
          pageSize={publicJobsPageSize}
        />
      </div>
    </main>
  );
}

function MaintainerLine({
  seasonName,
  maintainers,
}: {
  seasonName: string;
  maintainers: Array<{ name: string; affiliation: string; url: string }>;
}) {
  return (
    <p id="maintainers" className="scroll-mt-20 mt-2 text-xs text-muted-foreground">
      {maintainers.length === 0 ? (
        <>Maintainer contact has not been listed for {seasonName}.</>
      ) : (
        <>
          {seasonName} maintained by{" "}
          {maintainers.map((maintainer, index) => (
            <span key={maintainer.name}>
              {index > 0 ? ", " : null}
              {maintainer.url ? (
                <a href={maintainer.url} className="text-primary hover:underline">
                  {maintainer.name}
                </a>
              ) : (
                maintainer.name
              )}
              {maintainer.affiliation ? ` (${maintainer.affiliation})` : ""}
            </span>
          ))}
        </>
      )}
    </p>
  );
}

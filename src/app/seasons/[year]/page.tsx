import type { Metadata } from "next";
import { Download, FileJson } from "lucide-react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";

import { JobFilters } from "@/components/job-filters";
import { JobPagination } from "@/components/job-pagination";
import { JobTable, type JobTableEmptyState } from "@/components/job-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import {
  listPublicJobEditAccessForUser,
  listSavedJobFiltersForUser,
  listTrackedPublicApplicationsForUser,
  publicJobsPageSize,
} from "@/lib/db/queries";
import {
  buildJobFilterHref,
  buildJobSortLinks,
  normalizeJobFilters,
  normalizeJobPage,
  type NormalizedJobFilters,
  type SearchParamValue,
} from "@/lib/job-filter-utils";
import {
  describeJobSort,
  normalizeJobSort,
  type JobSort,
  type JobSortKey,
} from "@/lib/job-sort";
import {
  getPublicSeasonBySlug,
  listPublicJobsPageForSeason,
} from "@/lib/public-data";
import type { PublicJobRecord } from "@/lib/public-records";
import { getPublicSeasonArchiveNote } from "@/lib/seasons";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}): Promise<Metadata> {
  const { year } = await params;
  const season = await getPublicSeasonBySlug(year);
  if (!season) {
    notFound();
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
  // Keep request-only filters out of the static shell. Missing seasons are
  // rejected from blocking metadata before content streaming begins.
  await connection();
  return SeasonPageContent({ params, searchParams });
}

export async function SeasonPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ year: string }>;
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const [{ year }, rawSearchParams] = await Promise.all([params, searchParams]);
  const season = await getPublicSeasonBySlug(year);
  if (!season) {
    notFound();
  }

  const filters = normalizeJobFilters(rawSearchParams);
  const sort = normalizeJobSort({
    sort: rawSearchParams.sort,
    direction: rawSearchParams.direction,
  });
  const page = normalizeJobPage(rawSearchParams.page);
  const archiveNote = getPublicSeasonArchiveNote(season);
  const { jobs, totalCount } = await listPublicJobsPageForSeason(
    season.slug,
    filters,
    sort,
    page,
  );
  if (page > 1 && jobs.length === 0) {
    notFound();
  }
  const basePath = `/seasons/${season.slug}`;
  const sortLinks = buildJobSortLinks(filters, sort, basePath);
  const sortDescription = describeJobSort(sort);
  const firstResult = jobs.length > 0 ? (page - 1) * publicJobsPageSize + 1 : 0;
  const lastResult = firstResult + jobs.length - 1;
  const hasActiveFilters = Boolean(
    filters.q || filters.types.length || filters.regions.length || filters.tenureTracks.length,
  );
  const resultCountSummary = jobs.length === 0
    ? hasActiveFilters
      ? "No openings match your filters."
      : "No public openings for this season."
    : hasActiveFilters
      ? `Showing ${firstResult}–${lastResult} of ${totalCount} openings matching your filters.`
      : `Showing ${firstResult}–${lastResult} of ${totalCount} public openings for this season.`;
  const resultSummary = `${resultCountSummary} Sorted by ${sortDescription}.`;
  const emptyState = hasActiveFilters
    ? {
        title: "No openings match your filters.",
        guidance: "Try removing one or more filters to broaden your search.",
        action: {
          label: "Clear all filters",
          href: buildJobFilterHref(
            { q: "", types: [], regions: [], tenureTracks: [] },
            basePath,
            sort,
          ),
        },
      }
    : { title: "No public openings for this season." };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-4 flex flex-col gap-3 border-b pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold sm:text-3xl">{season.name}</h1>
            <Badge variant="neutral">
              {totalCount} {totalCount === 1 ? "opening" : "openings"}
            </Badge>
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
            <Link href="/jobs/new">Submit a job</Link>
          </Button>
        </div>
      </div>
      <Suspense
        fallback={(
          <JobFilters
            q={filters.q}
            types={filters.types}
            regions={filters.regions}
            tenureTracks={filters.tenureTracks}
            basePath={basePath}
            sort={sort}
          />
        )}
      >
        <PersonalizedJobFilters filters={filters} basePath={basePath} sort={sort} />
      </Suspense>
      <div className="mt-4">
        <Suspense
          fallback={(
            <JobTable
              jobs={jobs}
              caption={`${season.name} openings, sorted by ${sortDescription}`}
              emptyState={emptyState}
              listingPath={basePath}
              sort={sort}
              sortLinks={sortLinks}
            />
          )}
        >
          <PersonalizedJobTable
            jobs={jobs}
            caption={`${season.name} openings, sorted by ${sortDescription}`}
            emptyState={emptyState}
            listingPath={basePath}
            sort={sort}
            sortLinks={sortLinks}
          />
        </Suspense>
        <JobPagination
          basePath={basePath}
          filters={filters}
          sort={sort}
          currentPage={page}
          totalCount={totalCount}
          pageSize={publicJobsPageSize}
        />
      </div>
    </main>
  );
}

async function PersonalizedJobFilters({
  filters,
  basePath,
  sort,
}: {
  filters: NormalizedJobFilters;
  basePath: string;
  sort: JobSort;
}) {
  const currentUser = await getCurrentUser();
  const savedFilters = currentUser
    ? await listSavedJobFiltersForUser(currentUser.id)
    : [];
  return (
    <JobFilters
      q={filters.q}
      types={filters.types}
      regions={filters.regions}
      tenureTracks={filters.tenureTracks}
      savedFilters={savedFilters}
      canSave={Boolean(currentUser)}
      basePath={basePath}
      sort={sort}
    />
  );
}

async function PersonalizedJobTable({
  jobs,
  caption,
  emptyState,
  listingPath,
  sort,
  sortLinks,
}: {
  jobs: PublicJobRecord[];
  caption: string;
  emptyState: JobTableEmptyState;
  listingPath: string;
  sort: JobSort;
  sortLinks: Record<JobSortKey, string>;
}) {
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
      caption={caption}
      emptyState={emptyState}
      listingPath={listingPath}
      sort={sort}
      sortLinks={sortLinks}
    />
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

import type { Metadata } from "next";
import { Download, FileJson } from "lucide-react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

import { JobFilters } from "@/components/job-filters";
import { JobPagination } from "@/components/job-pagination";
import {
  JobResultsNavigationProvider,
  JobResultsPendingRegion,
} from "@/components/job-results-navigation";
import { JobTable } from "@/components/job-table";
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
  seasonJobsDefaultSort,
  type JobSort,
} from "@/lib/job-sort";
import {
  getPublicSeasonBySlug,
  listPublicJobsPageForSeason,
  listPublicSeasonModeratorNames,
} from "@/lib/public-data";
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

export default function SeasonPage({
  params,
  searchParams,
}: {
  params: Promise<{ year: string }>;
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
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
  }, seasonJobsDefaultSort);
  if (sort.key !== "deadline") {
    delete filters.showPastDeadlines;
  }
  const hidePastDeadlines = sort.key === "deadline" && !filters.showPastDeadlines;
  const queryFilters = {
    q: filters.q,
    types: filters.types,
    regions: filters.regions,
    tenureTracks: filters.tenureTracks,
    ...(hidePastDeadlines ? { excludePastDeadlines: true as const } : {}),
  };
  const page = normalizeJobPage(rawSearchParams.page);
  const archiveNote = getPublicSeasonArchiveNote(season);
  const [{ jobs, totalCount }, moderatorNames, currentUser] = await Promise.all([
    listPublicJobsPageForSeason(
      season.slug,
      queryFilters,
      sort,
      page,
    ),
    listPublicSeasonModeratorNames(season.slug),
    getCurrentUser(),
  ]);
  if (page > 1 && jobs.length === 0) {
    notFound();
  }
  const jobIds = jobs.map((job) => job.id);
  const [trackedApplications, editAccess] = currentUser
    ? await Promise.all([
        listTrackedPublicApplicationsForUser(
          currentUser.id,
          jobIds,
        ),
        listPublicJobEditAccessForUser(
          currentUser.id,
          jobIds,
        ),
      ])
    : [[], []];
  const basePath = `/seasons/${season.slug}`;
  const sortLinks = buildJobSortLinks(filters, sort, basePath, seasonJobsDefaultSort);
  const sortDescription = describeJobSort(sort);
  const firstResult = jobs.length > 0 ? (page - 1) * publicJobsPageSize + 1 : 0;
  const lastResult = firstResult + jobs.length - 1;
  const hasSearchFilters = Boolean(
    filters.q || filters.types.length || filters.regions.length || filters.tenureTracks.length,
  );
  const hasActiveFilters = hasSearchFilters || hidePastDeadlines;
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
          label: hidePastDeadlines && !hasSearchFilters
            ? "Show past deadlines"
            : "Clear all filters",
          href: buildJobFilterHref(
            {
              q: "",
              types: [],
              regions: [],
              tenureTracks: [],
              ...(sort.key === "deadline" ? { showPastDeadlines: true as const } : {}),
            },
            basePath,
            sort,
            seasonJobsDefaultSort,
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
          <ModeratorLine
            seasonName={season.name}
            maintainers={season.maintainers}
            moderatorNames={moderatorNames}
          />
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
      <JobResultsNavigationProvider>
        <Suspense
          fallback={(
            <JobFilters
              q={filters.q}
              types={filters.types}
              regions={filters.regions}
              tenureTracks={filters.tenureTracks}
              basePath={basePath}
              sort={sort}
              defaultSort={seasonJobsDefaultSort}
              showPastDeadlines={filters.showPastDeadlines}
            />
          )}
        >
          <PersonalizedJobFilters
            filters={filters}
            basePath={basePath}
            sort={sort}
          />
        </Suspense>
        <div className="mt-4">
          <JobResultsPendingRegion>
            <JobTable
              jobs={jobs}
              currentUser={currentUser}
              editAccess={editAccess}
              trackedApplications={trackedApplications}
              caption={`${season.name} openings, sorted by ${sortDescription}`}
              emptyState={emptyState}
              listingPath={basePath}
              sort={sort}
              sortLinks={sortLinks}
            />
          </JobResultsPendingRegion>
          <JobPagination
            basePath={basePath}
            filters={filters}
            sort={sort}
            defaultSort={seasonJobsDefaultSort}
            currentPage={page}
            totalCount={totalCount}
            pageSize={publicJobsPageSize}
          />
        </div>
      </JobResultsNavigationProvider>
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
      defaultSort={seasonJobsDefaultSort}
      showPastDeadlines={filters.showPastDeadlines}
    />
  );
}

function ModeratorLine({
  seasonName,
  maintainers,
  moderatorNames,
}: {
  seasonName: string;
  maintainers: Array<{ name: string; affiliation: string; url: string }>;
  moderatorNames: string[];
}) {
  const visibleMaintainers = maintainers.filter((maintainer) => (
    isVisibleModeratorName(maintainer.name)
  ));
  const maintainerNames = new Set(
    visibleMaintainers.map((maintainer) => normalizeModeratorName(maintainer.name)),
  );
  const additionalModeratorNames: string[] = [];
  for (const name of moderatorNames) {
    const normalizedName = normalizeModeratorName(name);
    if (!isVisibleModeratorName(name) || maintainerNames.has(normalizedName)) continue;
    maintainerNames.add(normalizedName);
    additionalModeratorNames.push(name.trim());
  }
  const hasCredits = visibleMaintainers.length > 0 || additionalModeratorNames.length > 0;

  return (
    <p id="maintainers" className="scroll-mt-20 mt-2 text-xs text-muted-foreground">
      {!hasCredits ? (
        <>Moderator contact has not been listed for {seasonName}.</>
      ) : (
        <>
          {seasonName} moderated by{" "}
          {visibleMaintainers.map((maintainer, index) => (
            <span key={`maintainer:${maintainer.name}:${index}`}>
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
          {additionalModeratorNames.map((name, index) => (
            <span key={`moderator:${name}`}>
              {visibleMaintainers.length > 0 || index > 0 ? ", " : null}
              {name}
            </span>
          ))}
        </>
      )}
    </p>
  );
}

function normalizeModeratorName(name: string): string {
  return name.trim().toLocaleLowerCase("en-US");
}

function isVisibleModeratorName(name: string): boolean {
  const normalizedName = normalizeModeratorName(name);
  return Boolean(normalizedName) && normalizedName !== "is jobs community";
}

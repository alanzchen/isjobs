import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import {
  moveApplicationStatusAction,
  updateTrackerTitlePreferenceAction,
} from "@/app/actions/applications";
import { CollectionPagination } from "@/components/collection-pagination";
import { TrackerSeasonSwitcher } from "@/components/tracker-season-switcher";
import { TrackerView } from "@/components/tracker-view";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import {
  getTrackerTitlePreferenceForUser,
  listApplicationsForUser,
} from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import { listPublicSeasons } from "@/lib/public-data";
import { formatSeasonLabel, resolveCurrentSeason } from "@/lib/seasons";

export const metadata: Metadata = {
  title: "Tracker",
  description: "Manage your private job-market application tracker.",
};

const trackerPageSize = 50;
const maximumCollectionPage = 200;

export default async function TrackerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  await connection();
  const [user, rawSearchParams, seasons] = await Promise.all([
    requirePageUser("/dashboard/tracker"),
    searchParams,
    listPublicSeasons(),
  ]);
  const currentSeason = resolveCurrentSeason(seasons);
  if (!currentSeason) notFound();

  const requestedSeason = Array.isArray(rawSearchParams.season)
    ? undefined
    : rawSearchParams.season;
  const selectedSeason = requestedSeason
    ? seasons.find((season) => season.slug === requestedSeason)
    : currentSeason;
  if (!selectedSeason) notFound();

  const page = normalizeJobPage(rawSearchParams.page);
  if (page > maximumCollectionPage) notFound();
  const [pageRows, initialTitlePreference] = await Promise.all([
    listApplicationsForUser(user.id, {
      seasonSlug: selectedSeason.slug,
      notesPreviewLength: 500,
      limit: trackerPageSize + 1,
      offset: (page - 1) * trackerPageSize,
    }),
    getTrackerTitlePreferenceForUser(user.id),
  ]);
  const hasNextPage = pageRows.length > trackerPageSize;
  const applications = pageRows.slice(0, trackerPageSize);
  if (page > 1 && applications.length === 0) notFound();
  const seasonLabel = formatSeasonLabel(selectedSeason.slug);

  return (
    <div className="grid gap-4 sm:gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-4 sm:items-end lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold sm:text-3xl">
            <span className="hidden sm:inline">{seasonLabel}</span>{" "}
            Tracker
          </h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Your private applications for the {seasonLabel} job market.
          </p>
        </div>
        <div className="justify-self-end">
          <TrackerSeasonSwitcher
            seasons={seasons.map((season) => ({ slug: season.slug }))}
            selectedSeasonSlug={selectedSeason.slug}
            currentSeasonSlug={currentSeason.slug}
          />
        </div>
        {applications.length > 0 ? (
          <div className="col-span-2 grid grid-cols-2 gap-2 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:flex lg:flex-wrap">
            <Button asChild className="h-11 w-full text-sm sm:h-9 lg:w-auto">
              <Link href={`/seasons/${selectedSeason.slug}`}>
                <Search className="h-4 w-4" />
                Browse jobs
              </Link>
            </Button>
            <Button asChild variant="outline" className="h-11 w-full text-sm sm:h-9 lg:w-auto">
              <Link href={`/dashboard/jobs/new?private=true&season=${selectedSeason.slug}`}>
                <Plus className="h-4 w-4" />
                Add private
              </Link>
            </Button>
          </div>
        ) : null}
      </div>

      <TrackerView
        applications={applications}
        seasonLabel={seasonLabel}
        seasonSlug={selectedSeason.slug}
        userId={user.id}
        initialTitlePreference={initialTitlePreference}
        onMoveStatus={moveApplicationStatusAction}
        onTitlePreferenceChange={updateTrackerTitlePreferenceAction}
      />
      <CollectionPagination
        basePath="/dashboard/tracker"
        currentPage={page}
        hasNextPage={hasNextPage}
        query={{ season: selectedSeason.slug }}
      />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Database, Plus } from "lucide-react";
import { notFound, redirect } from "next/navigation";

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
  listSeasons,
  listApplicationsForUser,
} from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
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
  const user = await requirePageUser("/dashboard/tracker");
  const rawSearchParams = await searchParams;
  const seasons = await listSeasons();
  const currentSeason = resolveCurrentSeason(seasons);
  if (!currentSeason) notFound();

  const requestedSeason = Array.isArray(rawSearchParams.season)
    ? undefined
    : rawSearchParams.season;
  if (!requestedSeason) {
    redirect(`/dashboard/tracker?season=${currentSeason.slug}`);
  }
  const selectedSeason = seasons.find((season) => season.slug === requestedSeason);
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
    <div className="grid gap-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">{seasonLabel} Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your private applications for the {seasonLabel} job market.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-end lg:flex">
          <TrackerSeasonSwitcher
            seasons={seasons.map((season) => ({ slug: season.slug }))}
            selectedSeasonSlug={selectedSeason.slug}
            currentSeasonSlug={currentSeason.slug}
          />
          <div className="grid gap-2 sm:flex sm:flex-wrap">
            <Button asChild className="w-full sm:w-auto">
              <Link href={`/seasons/${selectedSeason.slug}`}>
                <Database className="h-4 w-4" />
                Track public job
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href={`/dashboard/jobs/new?private=true&season=${selectedSeason.slug}`}>
                <Plus className="h-4 w-4" />
                Add private job
              </Link>
            </Button>
          </div>
        </div>
      </div>

      <TrackerView
        applications={applications}
        seasonLabel={seasonLabel}
        seasonSlug={selectedSeason.slug}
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

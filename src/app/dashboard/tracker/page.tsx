import type { Metadata } from "next";
import Link from "next/link";
import { Database, Plus } from "lucide-react";
import { notFound } from "next/navigation";

import {
  moveApplicationStatusAction,
  updateTrackerTitlePreferenceAction,
} from "@/app/actions/applications";
import { CollectionPagination } from "@/components/collection-pagination";
import { TrackerView } from "@/components/tracker-view";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import {
  getTrackerTitlePreferenceForUser,
  listApplicationsForUser,
} from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";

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
  const page = normalizeJobPage((await searchParams).page);
  if (page > maximumCollectionPage) notFound();
  const [pageRows, initialTitlePreference] = await Promise.all([
    listApplicationsForUser(user.id, {
      notesPreviewLength: 500,
      limit: trackerPageSize + 1,
      offset: (page - 1) * trackerPageSize,
    }),
    getTrackerTitlePreferenceForUser(user.id),
  ]);
  const hasNextPage = pageRows.length > trackerPageSize;
  const applications = pageRows.slice(0, trackerPageSize);
  if (page > 1 && applications.length === 0) notFound();

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Private job-market lifecycle table linked to public posts when possible.
          </p>
        </div>
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <Button asChild className="w-full sm:w-auto">
            <Link href="/jobs">
              <Database className="h-4 w-4" />
              Track public job
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/dashboard/jobs/new?private=true">
              <Plus className="h-4 w-4" />
              Add private job
            </Link>
          </Button>
        </div>
      </div>

      <TrackerView
        applications={applications}
        initialTitlePreference={initialTitlePreference}
        onMoveStatus={moveApplicationStatusAction}
        onTitlePreferenceChange={updateTrackerTitlePreferenceAction}
      />
      <CollectionPagination
        basePath="/dashboard/tracker"
        currentPage={page}
        hasNextPage={hasNextPage}
      />
    </div>
  );
}

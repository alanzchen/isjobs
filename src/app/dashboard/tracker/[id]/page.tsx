import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Database } from "lucide-react";
import { notFound } from "next/navigation";

import { ApplicationStatusForm } from "@/components/application-status-form";
import { CollectionPagination } from "@/components/collection-pagination";
import { TrackerApplicationSiteTools } from "@/components/tracker-application-site-tools";
import { TrackerJobAvailability } from "@/components/tracker-job-availability";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import {
  getApplicationForUser,
  getTrackerTitlePreferenceForUser,
  listApplicationEvents,
} from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import { formatSeasonLabel } from "@/lib/seasons";
import { getApplicationDisplayTitles } from "@/lib/tracker-board";
import {
  paginateTimelineEventRows,
  splitStatusChangeBody,
  type TimelineEntry,
} from "@/lib/timeline";
import { formatDate, titleize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Application details",
  description: "Review status, notes, and history for a private tracked application.",
};

const timelinePageSize = 50;
const maximumCollectionPage = 200;

export default async function TrackerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, SearchParamValue>>;
}) {
  const userPromise = params.then(({ id }) =>
    requirePageUser(`/dashboard/tracker/${id}`),
  );
  const [{ id }, user, rawSearchParams] = await Promise.all([
    params,
    userPromise,
    searchParams ?? Promise.resolve<Record<string, SearchParamValue>>({}),
  ]);
  const page = normalizeJobPage(rawSearchParams.page);
  if (page > maximumCollectionPage) notFound();
  const hasPreviousTimelineOverlap = page > 1;
  const timelineOffset = Math.max(0, (page - 1) * timelinePageSize - 1);
  const timelineWindowSize = timelinePageSize + (hasPreviousTimelineOverlap ? 1 : 0) + 2;
  const [application, pageRows, titlePreference] = await Promise.all([
    getApplicationForUser(id, user.id),
    listApplicationEvents(id, user.id, {
      limit: timelineWindowSize,
      offset: timelineOffset,
    }),
    getTrackerTitlePreferenceForUser(user.id),
  ]);
  if (!application) {
    notFound();
  }
  const { entries: timelineEntries, hasNextPage } = paginateTimelineEventRows({
    events: pageRows,
    hasPreviousOverlap: hasPreviousTimelineOverlap,
    pageSize: timelinePageSize,
  });
  if (page > 1 && timelineEntries.length === 0) notFound();

  const { primaryTitle, secondaryTitle } = getApplicationDisplayTitles(
    application,
    titlePreference,
  );
  const seasonSlug = application.seasonSlug;
  const seasonLabel = formatSeasonLabel(seasonSlug);
  return (
    <div className="grid gap-5">
      <TrackerApplicationSiteTools
        applicationId={application.id}
        seasonSlug={seasonSlug}
      />
      <Button asChild variant="ghost" size="sm" className="w-fit -ml-2">
        <Link href={`/dashboard/tracker?season=${encodeURIComponent(seasonSlug)}`}>
          <ArrowLeft className="h-4 w-4" />
          Back to {seasonLabel} tracker
        </Link>
      </Button>
      <section className="rounded-md border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">{primaryTitle}</h1>
            <p className="mt-1 text-muted-foreground">{secondaryTitle}</p>
          </div>
          {application.job?.status === "published" ? (
            <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
              <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                <Link href={`/jobs/${application.job.slug}`}>
                  <Database className="h-4 w-4" />
                  Public post
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
        <TrackerJobAvailability
          className="mt-4"
          presentation="notice"
          status={application.job?.status}
        />
        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Detail label="Status" value={titleize(application.status)} />
          <Detail label="Priority" value={titleize(application.priority)} />
          <Detail label="Deadline" value={formatDate(application.deadline)} />
          <Detail label="Created" value={formatDate(application.createdAt.slice(0, 10))} />
        </dl>
      </section>

      <ApplicationStatusForm applicationId={application.id} initialStatus={application.status} />

      <section className="rounded-md border bg-card p-4 sm:p-5">
        <div className="max-w-4xl">
          <h2 className="font-semibold">Timeline</h2>
          {timelineEntries.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No timeline events yet.</p>
          ) : (
            <ol className="ml-1 mt-5 border-l">
              {timelineEntries.map((event) => (
                <TimelineEvent key={event.id} event={event} />
              ))}
            </ol>
          )}
        </div>
      </section>
      <CollectionPagination
        basePath={`/dashboard/tracker/${id}`}
        currentPage={page}
        hasNextPage={hasNextPage}
        query={{ season: seasonSlug }}
      />
    </div>
  );
}

function TimelineEvent({
  event,
}: {
  event: TimelineEntry;
}) {
  const statusEvent = event.eventType === "status_changed" ? splitStatusChangeBody(event.body) : null;
  const summary = statusEvent?.label || (event.eventType === "note" ? "Note added" : titleize(event.eventType));
  const detail = event.note || statusEvent?.note || (statusEvent ? "" : event.body);

  return (
    <li className="relative pb-6 pl-6 last:pb-0">
      <span aria-hidden="true" className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
      <p className="text-sm font-medium leading-5">{summary}</p>
      <time className="mt-0.5 block text-xs text-muted-foreground">
        {new Date(event.occurredAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
      {detail ? (
        <p className="mt-2 whitespace-pre-line rounded-md bg-muted/40 px-3 py-2 text-sm text-foreground">
          {detail}
        </p>
      ) : null}
    </li>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}

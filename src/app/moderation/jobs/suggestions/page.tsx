import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CollectionPagination } from "@/components/collection-pagination";
import { JobEditSuggestionsPanel } from "@/components/job-edit-suggestions-panel";
import { ModerationPageHeader } from "@/components/moderation-page-header";
import { requirePageModerator } from "@/lib/auth";
import { getModerationAttentionCounts } from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import {
  listPendingJobEditSuggestionQueueForModerator,
  type ModerationJobEditSuggestionQueueItem,
} from "@/lib/services/job-suggestions";

export const metadata: Metadata = {
  title: "AI suggestion moderation",
  description: "Review pending AI job-edit suggestions across the moderation queue.",
};

const suggestionPageSize = 25;
const maximumCollectionPage = 200;
const suggestionPath = "/moderation/jobs/suggestions";

export default function ModerationJobSuggestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  return (
    <Suspense fallback={<ModerationSuggestionsFallback />}>
      <ModerationJobSuggestionsContent searchParams={searchParams} />
    </Suspense>
  );
}

export async function ModerationJobSuggestionsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  await connection();
  const [user, params] = await Promise.all([
    requirePageModerator(suggestionPath),
    searchParams,
  ]);
  const page = normalizeJobPage(params.page);
  if (page > maximumCollectionPage) notFound();

  const [pageRows, attentionCounts] = await Promise.all([
    listPendingJobEditSuggestionQueueForModerator(user, {
      limit: suggestionPageSize + 1,
      offset: (page - 1) * suggestionPageSize,
    }),
    getModerationAttentionCounts(user),
  ]);
  const hasNextPage = pageRows.length > suggestionPageSize;
  const queueItems = pageRows.slice(0, suggestionPageSize);
  if (page > 1 && queueItems.length === 0) notFound();
  const groups = groupQueueItemsByJob(queueItems);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6"
    >
      <ModerationPageHeader
        activeView="suggestions"
        attentionCounts={attentionCounts}
      />
      <div className="mb-4">
        <h2 className="text-lg font-semibold">Pending AI suggestions</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          Review the oldest pending corrections across every job you are authorized to
          moderate. Apply safe fields or decline a suggestion without leaving this queue.
        </p>
      </div>

      {groups.length > 0 ? (
        <div className="grid gap-5">
          {groups.map((group) => (
            <JobEditSuggestionsPanel
              key={group.job.id}
              jobId={group.job.id}
              jobSlug={group.job.slug}
              editHref={`/moderation/jobs/${group.job.id}/edit`}
              initialSuggestions={group.suggestions}
              heading={`AI suggestions for ${group.job.positionName}`}
              description={jobContext(group.job)}
              sectionId={`ai-edit-suggestions-${group.job.slug}`}
              variant="card"
            />
          ))}
        </div>
      ) : (
        <div className="rounded-md border border-dashed bg-card px-4 py-12 text-center">
          <h2 className="text-base font-semibold">No pending AI suggestions</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New agent-proposed corrections will appear here for moderator review.
          </p>
        </div>
      )}

      <div className="mt-5">
        <CollectionPagination
          basePath={suggestionPath}
          currentPage={page}
          hasNextPage={hasNextPage}
        />
      </div>
    </main>
  );
}

function groupQueueItemsByJob(
  items: ModerationJobEditSuggestionQueueItem[],
): Array<{
  job: ModerationJobEditSuggestionQueueItem["job"];
  suggestions: ModerationJobEditSuggestionQueueItem["suggestion"][];
}> {
  const groups = new Map<
    string,
    {
      job: ModerationJobEditSuggestionQueueItem["job"];
      suggestions: ModerationJobEditSuggestionQueueItem["suggestion"][];
    }
  >();

  for (const item of items) {
    const existing = groups.get(item.job.id);
    if (existing) {
      existing.suggestions.push(item.suggestion);
    } else {
      groups.set(item.job.id, {
        job: item.job,
        suggestions: [item.suggestion],
      });
    }
  }

  return [...groups.values()];
}

function jobContext(
  job: ModerationJobEditSuggestionQueueItem["job"],
): string {
  return [
    job.university,
    job.seasonSlug ? `${job.seasonSlug} season` : "",
  ].filter(Boolean).join(" · ");
}

function ModerationSuggestionsFallback() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-6"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Job moderation</h1>
      <p className="mt-2 text-sm text-muted-foreground">Loading AI suggestions…</p>
    </main>
  );
}

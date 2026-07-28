import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { CollectionPagination } from "@/components/collection-pagination";
import {
  JobDateSortControls,
  JobDateTableHead,
} from "@/components/job-date-sort-controls";
import { JobDeadline } from "@/components/job-deadline";
import { ModerationActionForm } from "@/components/moderation-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePageModerator } from "@/lib/auth";
import { listModerationJobs, listSeasons } from "@/lib/db/queries";
import { jobStatuses } from "@/lib/domain-values";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import {
  jobSortQuery,
  nextJobSort,
  normalizeJobSort,
  privateJobsDefaultSort,
  type JobSort,
  type JobSortKey,
} from "@/lib/job-sort";
import {
  buildModerationHref,
  normalizeModerationFilters,
  type NormalizedModerationFilters,
} from "@/lib/moderation-filters";
import { formatDate, titleize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Job moderation",
  description: "Review and manage submitted Information Systems job listings.",
};

const moderationPageSize = 50;
const maximumCollectionPage = 200;
const moderationPath = "/moderation/jobs";

export default function ModerationJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  return (
    <Suspense fallback={<ModerationJobsFallback />}>
      <ModerationJobsContent searchParams={searchParams} />
    </Suspense>
  );
}

export async function ModerationJobsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  await connection();
  const [user, params] = await Promise.all([
    requirePageModerator(moderationPath),
    searchParams,
  ]);
  const filters = normalizeModerationFilters(params);
  const page = normalizeJobPage(params.page);
  const sort = normalizeJobSort(params, privateJobsDefaultSort);
  const sortLinks = buildModerationSortLinks(filters, sort);
  if (page > maximumCollectionPage) notFound();
  const [pageRows, seasons] = await Promise.all([
    listModerationJobs(user, {
      q: filters.q,
      seasonSlug: filters.seasonSlug || undefined,
      status: filters.status,
      suggestions: filters.suggestions,
      limit: moderationPageSize + 1,
      offset: (page - 1) * moderationPageSize,
      sort,
    }),
    listSeasons(),
  ]);
  const hasNextPage = pageRows.length > moderationPageSize;
  const jobs = pageRows.slice(0, moderationPageSize);
  if (page > 1 && jobs.length === 0) notFound();

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <div className="mb-5 border-b pb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">Job moderation</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve pending submissions, review AI suggestions, archive stale openings, and keep the public database clean.
        </p>
      </div>
      <form
        method="get"
        className="mb-4 grid gap-3 rounded-md border bg-card p-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_160px_160px_160px_auto]"
      >
        {Object.entries(jobSortQuery(sort, privateJobsDefaultSort)).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Input name="q" type="search" defaultValue={filters.q} placeholder="Position, institution, department, or URL" aria-label="Search jobs" />
        <Select name="season" defaultValue={filters.seasonSlug} aria-label="Filter by season">
          <option value="">All seasons</option>
          {seasons.map((season) => <option key={season.id} value={season.slug}>{season.name}</option>)}
        </Select>
        <Select name="status" defaultValue={filters.status} aria-label="Filter by status">
          <option value="active">Active queue</option>
          {jobStatuses.map((status) => <option key={status} value={status}>{titleize(status)}</option>)}
        </Select>
        <Select
          name="suggestions"
          defaultValue={filters.suggestions}
          aria-label="Filter by AI suggestions"
        >
          <option value="any">AI suggestions: Any</option>
          <option value="pending">AI suggestions: Pending</option>
          <option value="none">AI suggestions: None</option>
        </Select>
        <Button type="submit" className="md:col-span-2 xl:col-span-1">
          Apply filters
        </Button>
      </form>
      <JobDateSortControls sort={sort} links={sortLinks} className="mb-4 xl:hidden" />
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block xl:table">
          <caption className="sr-only">Job listings available to this moderator</caption>
          <TableHeader className="hidden xl:table-header-group">
            <TableRow>
              <TableHead>Position</TableHead>
              <TableHead>Institution</TableHead>
              <TableHead>Season</TableHead>
              <TableHead>Status</TableHead>
              <JobDateTableHead
                field="deadline"
                label="Deadline"
                sort={sort}
                href={sortLinks.deadline}
              />
              <JobDateTableHead
                field="posted"
                label="Job posted"
                sort={sort}
                href={sortLinks.posted}
              />
              <JobDateTableHead
                field="added"
                label="Added to IS Jobs"
                sort={sort}
                href={sortLinks.added}
              />
              <TableHead>AI suggestions</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="block divide-y xl:table-row-group xl:divide-y-0">
            {jobs.map((job) => (
              <TableRow key={job.id} className="grid gap-3 p-3 xl:table-row xl:p-0">
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <h2 className="line-clamp-2 text-sm font-semibold leading-5 xl:font-medium">
                    {job.positionName}
                  </h2>
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary hover:underline"
                  >
                    Open source posting
                  </a>
                </TableCell>
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <div className="font-medium xl:font-normal">{job.university}</div>
                  <div className="text-xs leading-5 text-muted-foreground">
                    {job.schoolDepartment || "Department not specified"}
                  </div>
                </TableCell>
                <ResponsiveModerationCell label="Season">
                  <Badge variant="neutral" className="xl:border-0 xl:bg-transparent xl:px-0 xl:py-0 xl:text-foreground">
                    {job.seasonName}
                  </Badge>
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Status">
                  <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Deadline">
                  <JobDeadline
                    deadline={job.deadline}
                    isPriority={job.deadlineIsPriority}
                  />
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Job posted">
                  {job.postedOn ? (
                    <time dateTime={job.postedOn}>{formatDate(job.postedOn)}</time>
                  ) : (
                    "Not provided"
                  )}
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Added to IS Jobs">
                  <time dateTime={job.createdAt}>{formatDate(job.createdAt.slice(0, 10))}</time>
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="AI suggestions">
                  {job.pendingSuggestionCount > 0 ? (
                    <Link
                      href={`/jobs/${job.slug}#ai-edit-suggestions`}
                      className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Badge variant="blue">
                        {job.pendingSuggestionCount} pending
                      </Badge>
                    </Link>
                  ) : (
                    <span aria-label="No pending AI suggestions">—</span>
                  )}
                </ResponsiveModerationCell>
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <ModerationActions jobId={job.id} status={job.status} />
                </TableCell>
              </TableRow>
            ))}
            {jobs.length === 0 ? (
              <TableRow className="block xl:table-row">
                <TableCell colSpan={9} className="block py-10 text-center text-muted-foreground xl:table-cell">
                  No jobs match these filters.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4">
        <CollectionPagination
          basePath={buildModerationHref(filters)}
          currentPage={page}
          hasNextPage={hasNextPage}
          query={jobSortQuery(sort, privateJobsDefaultSort)}
        />
      </div>
    </main>
  );
}

function buildModerationSortLinks(
  filters: NormalizedModerationFilters,
  currentSort: JobSort,
): Record<JobSortKey, string> {
  return {
    deadline: buildModerationSortHref(filters, nextJobSort(currentSort, "deadline")),
    posted: buildModerationSortHref(filters, nextJobSort(currentSort, "posted")),
    added: buildModerationSortHref(filters, nextJobSort(currentSort, "added")),
  };
}

function buildModerationSortHref(
  filters: NormalizedModerationFilters,
  sort: JobSort,
): string {
  const url = new URL(buildModerationHref(filters), "https://isjobs.invalid");
  for (const [name, value] of Object.entries(jobSortQuery(sort, privateJobsDefaultSort))) {
    url.searchParams.set(name, value);
  }
  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

function ModerationJobsFallback() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      <h1 className="text-2xl font-semibold sm:text-3xl">Job moderation</h1>
      <p className="mt-2 text-sm text-muted-foreground">Checking moderation access…</p>
    </main>
  );
}

function ResponsiveModerationCell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <TableCell className="flex items-center justify-between gap-3 p-0 text-xs xl:table-cell xl:px-3 xl:py-2 xl:text-sm">
      <span className="font-semibold uppercase text-muted-foreground xl:hidden">{label}: </span>
      <span className="xl:whitespace-nowrap">{children}</span>
    </TableCell>
  );
}

function ModerationActions({ jobId, status }: { jobId: string; status: string }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
      <Button asChild type="button" size="sm" variant="outline" className="w-full sm:w-auto">
        <Link href={`/moderation/jobs/${jobId}/edit`}>Edit</Link>
      </Button>
      {status === "pending" ? (
        <>
          <ModerationActionForm action="approve" jobId={jobId} />
          <ModerationActionForm action="reject" jobId={jobId} />
        </>
      ) : null}
      {status === "published" ? (
        <ModerationActionForm action="archive" jobId={jobId} />
      ) : null}
      {status === "archived" ? (
        <ModerationActionForm action="republish" jobId={jobId} />
      ) : null}
      {status === "rejected" ? (
        <ModerationActionForm action="reopen" jobId={jobId} />
      ) : null}
    </div>
  );
}

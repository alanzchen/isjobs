import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CollectionPagination } from "@/components/collection-pagination";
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
import { buildModerationHref, normalizeModerationFilters } from "@/lib/moderation-filters";
import { formatDate, titleize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Job moderation",
  description: "Review and manage submitted Information Systems job listings.",
};

const moderationPageSize = 50;
const maximumCollectionPage = 200;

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

async function ModerationJobsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const user = await requirePageModerator("/moderation/jobs");
  const params = await searchParams;
  const filters = normalizeModerationFilters(params);
  const page = normalizeJobPage(params.page);
  if (page > maximumCollectionPage) notFound();
  const [pageRows, seasons] = await Promise.all([
    listModerationJobs(user, {
      q: filters.q,
      seasonSlug: filters.seasonSlug || undefined,
      status: filters.status,
      limit: moderationPageSize + 1,
      offset: (page - 1) * moderationPageSize,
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
          Approve pending submissions, archive stale openings, and keep the public database clean.
        </p>
      </div>
      <form method="get" className="mb-4 grid gap-3 rounded-md border bg-card p-3 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
        <Input name="q" type="search" defaultValue={filters.q} placeholder="Position, institution, department, or URL" aria-label="Search jobs" />
        <Select name="season" defaultValue={filters.seasonSlug} aria-label="Filter by season">
          <option value="">All seasons</option>
          {seasons.map((season) => <option key={season.id} value={season.slug}>{season.name}</option>)}
        </Select>
        <Select name="status" defaultValue={filters.status} aria-label="Filter by status">
          <option value="active">Active queue</option>
          {jobStatuses.map((status) => <option key={status} value={status}>{titleize(status)}</option>)}
        </Select>
        <Button type="submit">Apply filters</Button>
      </form>
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block sm:table">
          <caption className="sr-only">Job listings available to this moderator</caption>
          <TableHeader className="hidden sm:table-header-group">
            <TableRow>
              <TableHead>Position</TableHead>
              <TableHead>Institution</TableHead>
              <TableHead>Season</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="block divide-y sm:table-row-group sm:divide-y-0">
            {jobs.map((job) => (
              <TableRow key={job.id} className="grid gap-3 p-3 sm:table-row sm:p-0">
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <h2 className="line-clamp-2 text-sm font-semibold leading-5 sm:font-medium">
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
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <div className="font-medium sm:font-normal">{job.university}</div>
                  <div className="text-xs leading-5 text-muted-foreground">
                    {job.schoolDepartment || "Department not specified"}
                  </div>
                </TableCell>
                <ResponsiveModerationCell label="Season">
                  <Badge variant="neutral" className="sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:text-foreground">
                    {job.seasonName}
                  </Badge>
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Status">
                  <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                </ResponsiveModerationCell>
                <ResponsiveModerationCell label="Deadline">
                  {formatDate(job.deadline)}
                </ResponsiveModerationCell>
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <ModerationActions jobId={job.id} status={job.status} />
                </TableCell>
              </TableRow>
            ))}
            {jobs.length === 0 ? (
              <TableRow className="block sm:table-row">
                <TableCell colSpan={6} className="block py-10 text-center text-muted-foreground sm:table-cell">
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
        />
      </div>
    </main>
  );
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
    <TableCell className="flex items-center justify-between gap-3 p-0 text-xs sm:table-cell sm:px-3 sm:py-2 sm:text-sm">
      <span className="font-semibold uppercase text-muted-foreground sm:hidden">{label}: </span>
      <span className="sm:whitespace-nowrap">{children}</span>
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

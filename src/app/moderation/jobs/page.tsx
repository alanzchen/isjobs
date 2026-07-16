import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CollectionPagination } from "@/components/collection-pagination";
import {
  JobDateSortControls,
  JobDateTableHead,
} from "@/components/job-date-sort-controls";
import { ModerationActionForm } from "@/components/moderation-action-form";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePageModerator } from "@/lib/auth";
import { listModerationJobs } from "@/lib/db/queries";
import {
  buildJobSortLinks,
  normalizeJobPage,
  type SearchParamValue,
} from "@/lib/job-filter-utils";
import {
  jobSortQuery,
  normalizeJobSort,
  privateJobsDefaultSort,
} from "@/lib/job-sort";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Job moderation",
  description: "Review and manage submitted Information Systems job listings.",
};

const moderationPageSize = 50;
const maximumCollectionPage = 200;
const moderationPath = "/moderation/jobs";
const emptyJobFilters = { q: "", types: [], regions: [] };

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
  const user = await requirePageModerator(moderationPath);
  const parameters = await searchParams;
  const page = normalizeJobPage(parameters.page);
  const sort = normalizeJobSort(parameters, privateJobsDefaultSort);
  const sortLinks = buildJobSortLinks(
    emptyJobFilters,
    sort,
    moderationPath,
    privateJobsDefaultSort,
  );
  if (page > maximumCollectionPage) notFound();
  const pageRows = await listModerationJobs(user, {
    limit: moderationPageSize + 1,
    offset: (page - 1) * moderationPageSize,
    sort,
  });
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
      <JobDateSortControls sort={sort} links={sortLinks} className="mb-4 xl:hidden" />
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block xl:table">
          <caption className="sr-only">Jobs awaiting moderation</caption>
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
                  {job.deadline ? (
                    <time dateTime={job.deadline}>{formatDate(job.deadline)}</time>
                  ) : (
                    "Rolling"
                  )}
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
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <ModerationActions jobId={job.id} status={job.status} />
                </TableCell>
              </TableRow>
            ))}
            {jobs.length === 0 ? (
              <TableRow className="block xl:table-row">
                <TableCell colSpan={8} className="block py-10 text-center text-muted-foreground xl:table-cell">
                  No jobs require moderation.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4">
        <CollectionPagination
          basePath={moderationPath}
          currentPage={page}
          hasNextPage={hasNextPage}
          query={jobSortQuery(sort, privateJobsDefaultSort)}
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
    <TableCell className="flex items-center justify-between gap-3 p-0 text-xs xl:table-cell xl:px-3 xl:py-2 xl:text-sm">
      <span className="font-semibold uppercase text-muted-foreground xl:hidden">{label}: </span>
      <span className="xl:whitespace-nowrap">{children}</span>
    </TableCell>
  );
}

function ModerationActions({ jobId, status }: { jobId: string; status: string }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      {status === "pending" ? (
        <>
          <ModerationActionForm action="approve" jobId={jobId} />
          <ModerationActionForm action="reject" jobId={jobId} />
        </>
      ) : null}
      {status === "published" ? (
        <ModerationActionForm action="archive" jobId={jobId} />
      ) : null}
    </div>
  );
}

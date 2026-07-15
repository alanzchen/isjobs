import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CollectionPagination } from "@/components/collection-pagination";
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
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import { formatDate } from "@/lib/utils";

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
  const page = normalizeJobPage((await searchParams).page);
  if (page > maximumCollectionPage) notFound();
  const pageRows = await listModerationJobs(user, {
    limit: moderationPageSize + 1,
    offset: (page - 1) * moderationPageSize,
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
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block sm:table">
          <caption className="sr-only">Jobs awaiting moderation</caption>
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
                  No jobs require moderation.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4">
        <CollectionPagination
          basePath="/moderation/jobs"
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

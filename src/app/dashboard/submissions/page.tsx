import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CollectionPagination } from "@/components/collection-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePageUser } from "@/lib/auth";
import { listSubmittedJobsForUser } from "@/lib/db/queries";
import { normalizeJobPage, type SearchParamValue } from "@/lib/job-filter-utils";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Submissions",
  description: "Review the moderation status of jobs you submitted.",
};

const submissionsPageSize = 50;
const maximumCollectionPage = 200;

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const user = await requirePageUser("/dashboard/submissions");
  const page = normalizeJobPage((await searchParams).page);
  if (page > maximumCollectionPage) notFound();
  const pageRows = await listSubmittedJobsForUser(user.id, {
    limit: submissionsPageSize + 1,
    offset: (page - 1) * submissionsPageSize,
  });
  const hasNextPage = pageRows.length > submissionsPageSize;
  const jobs = pageRows.slice(0, submissionsPageSize);
  if (page > 1 && jobs.length === 0) notFound();

  return (
    <div className="grid gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Submissions</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review state for jobs you added to the database.</p>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href="/dashboard/jobs/new">Submit job</Link>
        </Button>
      </div>
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block sm:table">
          <caption className="sr-only">Submitted jobs</caption>
          <TableHeader className="hidden sm:table-header-group">
            <TableRow>
              <TableHead>Position</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead>Job posted</TableHead>
              <TableHead>Added to IS Jobs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="block divide-y sm:table-row-group sm:divide-y-0">
            {jobs.map((job) => (
              <TableRow key={job.id} className="grid gap-3 p-3 sm:table-row sm:p-0">
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <h2 className="line-clamp-2 text-sm font-semibold leading-5 sm:font-normal">
                    {job.positionName}
                  </h2>
                </TableCell>
                <ResponsiveSubmissionCell label="Status">
                  <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Deadline">
                  {formatDate(job.deadline)}
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Job posted">
                  {job.postedOn ? formatDate(job.postedOn) : "Not provided"}
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Added to IS Jobs">
                  {formatDate(job.createdAt.slice(0, 10))}
                </ResponsiveSubmissionCell>
              </TableRow>
            ))}
            {jobs.length === 0 ? (
              <TableRow className="block sm:table-row">
                <TableCell colSpan={5} className="block py-10 text-center text-muted-foreground sm:table-cell">
                  No submissions yet.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <CollectionPagination
        basePath="/dashboard/submissions"
        currentPage={page}
        hasNextPage={hasNextPage}
      />
    </div>
  );
}

function ResponsiveSubmissionCell({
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

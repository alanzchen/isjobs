import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CollectionPagination } from "@/components/collection-pagination";
import {
  JobDateSortControls,
  JobDateTableHead,
} from "@/components/job-date-sort-controls";
import { JobDeadline } from "@/components/job-deadline";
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
  title: "Submissions",
  description: "Review the moderation status of jobs you submitted.",
};

const submissionsPageSize = 50;
const maximumCollectionPage = 200;
const submissionsPath = "/dashboard/submissions";
const emptyJobFilters = {
  q: "",
  types: [],
  regions: [],
  tenureTracks: [],
  researchClassifications: [],
};

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const [user, parameters] = await Promise.all([
    requirePageUser(submissionsPath),
    searchParams,
  ]);
  const page = normalizeJobPage(parameters.page);
  const sort = normalizeJobSort(parameters, privateJobsDefaultSort);
  const sortLinks = buildJobSortLinks(
    emptyJobFilters,
    sort,
    submissionsPath,
    privateJobsDefaultSort,
  );
  if (page > maximumCollectionPage) notFound();
  const pageRows = await listSubmittedJobsForUser(user.id, {
    limit: submissionsPageSize + 1,
    offset: (page - 1) * submissionsPageSize,
    sort,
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
      <JobDateSortControls sort={sort} links={sortLinks} className="xl:hidden" />
      <div className="overflow-hidden rounded-md border bg-card">
        <Table className="block xl:table">
          <caption className="sr-only">Submitted jobs</caption>
          <TableHeader className="hidden xl:table-header-group">
            <TableRow>
              <TableHead>Position</TableHead>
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
                  <h2 className="line-clamp-2 text-sm font-semibold leading-5 xl:font-normal">
                    {job.positionName}
                  </h2>
                </TableCell>
                <ResponsiveSubmissionCell label="Status">
                  <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Deadline">
                  <JobDeadline
                    deadline={job.deadline}
                    isPriority={job.deadlineIsPriority}
                  />
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Job posted">
                  {job.postedOn ? (
                    <time dateTime={job.postedOn}>{formatDate(job.postedOn)}</time>
                  ) : (
                    "Not provided"
                  )}
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Added to IS Jobs">
                  <time dateTime={job.createdAt}>{formatDate(job.createdAt.slice(0, 10))}</time>
                </ResponsiveSubmissionCell>
                <ResponsiveSubmissionCell label="Actions">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/dashboard/submissions/${job.id}/edit`}>Edit</Link>
                  </Button>
                </ResponsiveSubmissionCell>
              </TableRow>
            ))}
            {jobs.length === 0 ? (
              <TableRow className="block xl:table-row">
                <TableCell colSpan={6} className="block py-10 text-center text-muted-foreground xl:table-cell">
                  No submissions yet.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <CollectionPagination
        basePath={submissionsPath}
        currentPage={page}
        hasNextPage={hasNextPage}
        query={jobSortQuery(sort, privateJobsDefaultSort)}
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
    <TableCell className="flex items-center justify-between gap-3 p-0 text-xs xl:table-cell xl:px-3 xl:py-2 xl:text-sm">
      <span className="font-semibold uppercase text-muted-foreground xl:hidden">{label}: </span>
      <span className="xl:whitespace-nowrap">{children}</span>
    </TableCell>
  );
}

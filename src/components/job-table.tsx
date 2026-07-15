import Link from "next/link";
import { CheckCircle2, ListPlus, LogIn } from "lucide-react";

import { trackPublicJobAction } from "@/app/actions/applications";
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
import type { PublicUser } from "@/lib/db/types";
import type { PublicJobRecord } from "@/lib/public-records";
import { cn, formatDate, titleize } from "@/lib/utils";

export type JobTableEmptyState = {
  title: string;
  guidance?: string;
  action?: { label: string; href: string };
};

type JobTableProps = {
  jobs: PublicJobRecord[];
  currentUser?: PublicUser;
  trackedApplications?: Array<{ jobId: string; applicationId: string }>;
  showTrackerAction?: boolean;
  caption?: string;
  emptyState?: JobTableEmptyState;
};

export function JobTable({
  jobs,
  currentUser,
  trackedApplications = [],
  showTrackerAction = true,
  caption = "Job openings",
  emptyState = { title: "No jobs available." },
}: JobTableProps) {
  const trackedApplicationByJobId = new Map(
    trackedApplications.map((application) => [application.jobId, application.applicationId]),
  );

  if (jobs.length === 0) {
    return (
      <div className="rounded-md border bg-card px-4 py-10 text-center">
        <h2 className="text-base font-semibold">{emptyState.title}</h2>
        {emptyState.guidance ? (
          <p className="mt-1 text-sm text-muted-foreground">{emptyState.guidance}</p>
        ) : null}
        {emptyState.action ? (
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link href={emptyState.action.href}>{emptyState.action.label}</Link>
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <Table data-testid="job-list" className="block xl:table xl:min-w-[1120px] xl:table-fixed">
        <caption className="sr-only">{caption}</caption>
        <colgroup className="hidden xl:table-column-group">
          <col className={showTrackerAction ? "w-[27%]" : "w-[31%]"} />
          <col className={showTrackerAction ? "w-[27%]" : "w-[36%]"} />
          <col className="w-[10%]" />
          <col className={showTrackerAction ? "w-[12%]" : "w-[13%]"} />
          <col className="w-[10%]" />
          {showTrackerAction ? <col className="w-[14%]" /> : null}
        </colgroup>
        <TableHeader className="hidden xl:table-header-group">
          <TableRow>
            <TableHead>Position</TableHead>
            <TableHead>Institution</TableHead>
            <TableHead className="whitespace-nowrap">Region</TableHead>
            <TableHead className="whitespace-nowrap">Track</TableHead>
            <TableHead className="whitespace-nowrap">Deadline</TableHead>
            {showTrackerAction ? (
              <TableHead className="whitespace-nowrap text-right">My tracker</TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody className="block divide-y xl:table-row-group xl:divide-y-0">
          {jobs.map((job) => {
            const trackedApplicationId = trackedApplicationByJobId.get(job.id);
            return (
              <TableRow
                key={job.id}
                data-testid={`job-row-${job.id}`}
                className="grid gap-3 p-3 xl:table-row xl:p-0"
              >
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <h3>
                    <Link
                      href={`/jobs/${job.slug}`}
                      className="line-clamp-2 text-sm font-semibold leading-5 text-foreground hover:underline xl:font-medium"
                    >
                      {job.positionName}
                    </Link>
                  </h3>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {job.type.map((type) => (
                      <Badge key={type} variant="blue">
                        {type}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2">
                  <div className="font-medium">{job.university}</div>
                  <div className="text-xs leading-5 text-muted-foreground xl:truncate">
                    {job.schoolDepartment || "Department not specified"}
                  </div>
                </TableCell>
                <ResponsiveTableCell label="Region">{job.region}</ResponsiveTableCell>
                <ResponsiveTableCell label="Track">
                  <Badge
                    variant={job.tenureTrack === "tenure_track" ? "success" : "neutral"}
                    className="whitespace-nowrap"
                  >
                    {titleize(job.tenureTrack)}
                  </Badge>
                </ResponsiveTableCell>
                <ResponsiveTableCell label="Deadline">{formatDate(job.deadline)}</ResponsiveTableCell>
                {showTrackerAction ? (
                  <TableCell className="block p-0 xl:table-cell xl:px-3 xl:py-2 xl:text-right">
                    <TrackerAction
                      currentUser={currentUser}
                      jobId={job.id}
                      returnTo={`/jobs/${job.slug}`}
                      trackedApplicationId={trackedApplicationId}
                      className="w-full xl:inline-flex xl:w-auto"
                      buttonClassName="w-full xl:w-auto"
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function ResponsiveTableCell({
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

function TrackerAction({
  currentUser,
  jobId,
  returnTo,
  trackedApplicationId,
  className,
  buttonClassName,
}: {
  currentUser?: PublicUser;
  jobId: string;
  returnTo: string;
  trackedApplicationId?: string;
  className?: string;
  buttonClassName?: string;
}) {
  if (trackedApplicationId) {
    return (
      <Button asChild variant="secondary" size="sm" className={buttonClassName}>
        <Link href={`/dashboard/tracker/${trackedApplicationId}`}>
          <CheckCircle2 className="h-4 w-4" />
          Added
        </Link>
      </Button>
    );
  }

  if (!currentUser) {
    return (
      <Button asChild variant="outline" size="sm" className={buttonClassName}>
        <Link href={`/sign-in?returnTo=${encodeURIComponent(returnTo)}`}>
          <LogIn className="h-4 w-4" />
          Sign in to track
        </Link>
      </Button>
    );
  }

  return (
    <form action={trackPublicJobAction} className={cn("inline-flex", className)}>
      <input type="hidden" name="jobId" value={jobId} />
      <Button type="submit" variant="outline" size="sm" className={buttonClassName}>
        <ListPlus className="h-4 w-4" />
        Track
      </Button>
    </form>
  );
}

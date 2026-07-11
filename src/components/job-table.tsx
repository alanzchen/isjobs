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
      <div data-testid="mobile-job-list" className="divide-y xl:hidden">
        {jobs.map((job) => {
          const trackedApplicationId = trackedApplicationByJobId.get(job.id);
          return (
            <article key={job.id} data-testid={`mobile-job-card-${job.id}`} className="grid gap-3 p-3">
              <div className="min-w-0">
                <h3>
                  <Link
                    href={`/jobs/${job.slug}`}
                    className="line-clamp-2 text-sm font-semibold leading-5 text-foreground hover:underline"
                  >
                    {job.positionName}
                  </Link>
                </h3>
                <p className="mt-1 text-sm font-medium leading-5">{job.university}</p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  {job.schoolDepartment || "Department not specified"}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {job.type.map((type) => (
                  <Badge key={type} variant="blue">
                    {type}
                  </Badge>
                ))}
                <Badge variant={job.tenureTrack === "tenure_track" ? "success" : "neutral"}>
                  {titleize(job.tenureTrack)}
                </Badge>
              </div>

              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="font-semibold uppercase text-muted-foreground">Region</dt>
                  <dd className="mt-0.5">{job.region}</dd>
                </div>
                <div>
                  <dt className="font-semibold uppercase text-muted-foreground">Deadline</dt>
                  <dd className="mt-0.5">{formatDate(job.deadline)}</dd>
                </div>
              </dl>

              {showTrackerAction ? (
                <TrackerAction
                  currentUser={currentUser}
                  jobId={job.id}
                  returnTo={`/jobs/${job.slug}`}
                  trackedApplicationId={trackedApplicationId}
                  className="w-full"
                  buttonClassName="w-full"
                />
              ) : null}
            </article>
          );
        })}
      </div>

      <div data-testid="desktop-job-table" className="hidden overflow-x-auto xl:block">
        <Table className="min-w-[1120px] table-fixed">
          <caption className="sr-only">{caption}</caption>
          <colgroup>
            <col className={showTrackerAction ? "w-[27%]" : "w-[31%]"} />
            <col className={showTrackerAction ? "w-[27%]" : "w-[36%]"} />
            <col className="w-[10%]" />
            <col className={showTrackerAction ? "w-[12%]" : "w-[13%]"} />
            <col className={showTrackerAction ? "w-[10%]" : "w-[10%]"} />
            {showTrackerAction ? <col className="w-[14%]" /> : null}
          </colgroup>
          <TableHeader>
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
          <TableBody>
            {jobs.map((job) => {
              const trackedApplicationId = trackedApplicationByJobId.get(job.id);
              return (
                <TableRow key={job.id}>
                  <TableCell>
                    <Link href={`/jobs/${job.slug}`} className="font-medium text-foreground hover:underline">
                      {job.positionName}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {job.type.map((type) => (
                        <Badge key={type} variant="blue">
                          {type}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{job.university}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {job.schoolDepartment || "Department not specified"}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{job.region}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      variant={job.tenureTrack === "tenure_track" ? "success" : "neutral"}
                      className="whitespace-nowrap"
                    >
                      {titleize(job.tenureTrack)}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(job.deadline)}</TableCell>
                  {showTrackerAction ? (
                    <TableCell className="whitespace-nowrap text-right">
                      <TrackerAction
                        currentUser={currentUser}
                        jobId={job.id}
                        returnTo={`/jobs/${job.slug}`}
                        trackedApplicationId={trackedApplicationId}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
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

import Link from "next/link";
import { CheckCircle2, ListPlus, LogIn, Pencil } from "lucide-react";
import { cache, Suspense } from "react";

import { trackPublicJobFromListingAction } from "@/app/actions/applications";
import { JobDateTableHeadContent } from "@/components/job-date-sort-controls";
import { JobResultsLink } from "@/components/job-results-navigation";
import {
  JobTableGrid,
  type JobTableColumn,
  type JobTableGridRow,
} from "@/components/job-table-grid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import {
  listPublicJobEditAccessForUser,
  listTrackedPublicApplicationsForUser,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import {
  publicJobsDefaultSort,
  type JobSort,
  type JobSortKey,
} from "@/lib/job-sort";
import {
  getJobEditHref,
  type JobEditAccess,
} from "@/lib/job-edit-access";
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
  editAccess?: readonly JobEditAccess[];
  trackedApplications?: Array<{ jobId: string; applicationId: string }>;
  showTrackerAction?: boolean;
  personalizeActions?: boolean;
  caption?: string;
  emptyState?: JobTableEmptyState;
  listingPath?: string;
  sort?: JobSort;
  sortLinks?: Record<JobSortKey, string>;
};

export function JobTable({
  jobs,
  currentUser,
  editAccess = [],
  trackedApplications = [],
  showTrackerAction = true,
  personalizeActions = false,
  caption = "Job openings",
  emptyState = { title: "No jobs available." },
  listingPath = "/",
  sort = publicJobsDefaultSort,
  sortLinks,
}: JobTableProps) {
  const trackedApplicationByJobId = new Map(
    trackedApplications.map((application) => [application.jobId, application.applicationId]),
  );
  const editAccessByJobId = new Map(
    editAccess.map((access) => [access.jobId, access]),
  );
  const hasEditActions = editAccess.length > 0;
  const reservesEditActions = hasEditActions || personalizeActions;
  const showActionColumn = showTrackerAction || hasEditActions || personalizeActions;

  if (jobs.length === 0) {
    return (
      <div className="grid gap-3">
        <div className="rounded-md border bg-card px-4 py-10 text-center">
          <h2 className="text-base font-semibold">{emptyState.title}</h2>
          {emptyState.guidance ? (
            <p className="mt-1 text-sm text-muted-foreground">{emptyState.guidance}</p>
          ) : null}
          {emptyState.action ? (
            <Button asChild variant="outline" size="sm" className="mt-4">
              <JobResultsLink href={emptyState.action.href}>
                {emptyState.action.label}
              </JobResultsLink>
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  const columns: JobTableColumn[] = [
    {
      id: "position",
      label: "Position",
      header: "Position",
      defaultWidth: 210,
      minWidth: 192,
      maxWidth: 520,
      initialHeaderClassName: "min-w-48",
      initialCellClassName: "min-w-48",
    },
    {
      id: "institution",
      label: "Institution",
      header: "Institution",
      defaultWidth: 215,
      minWidth: 176,
      maxWidth: 520,
      initialHeaderClassName: "max-w-72",
      initialCellClassName: "max-w-72",
    },
    {
      id: "region",
      label: "Region",
      header: "Region",
      defaultWidth: 125,
      minWidth: 104,
      maxWidth: 320,
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-sm",
    },
    {
      id: "track",
      label: "Track",
      header: "Track",
      defaultWidth: 125,
      minWidth: 104,
      maxWidth: 280,
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-sm",
    },
    {
      id: "deadline",
      label: "Deadline",
      header: (
        <JobDateTableHeadContent
          field="deadline"
          label="Deadline"
          sort={sort}
          href={sortLinks?.deadline}
        />
      ),
      defaultWidth: 110,
      minWidth: 104,
      maxWidth: 280,
      ariaSort: getColumnAriaSort(sort, "deadline"),
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-sm",
    },
    {
      id: "posted",
      label: "Posted",
      header: (
        <JobDateTableHeadContent
          field="posted"
          label="Posted"
          accessibleLabel="Job posted"
          sort={sort}
          href={sortLinks?.posted}
        />
      ),
      defaultWidth: 105,
      minWidth: 104,
      maxWidth: 280,
      ariaSort: getColumnAriaSort(sort, "posted"),
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-sm",
    },
    {
      id: "added",
      label: "Added",
      header: (
        <JobDateTableHeadContent
          field="added"
          label="Added"
          accessibleLabel="Added to IS Jobs"
          sort={sort}
          href={sortLinks?.added}
        />
      ),
      defaultWidth: 105,
      minWidth: 104,
      maxWidth: 280,
      ariaSort: getColumnAriaSort(sort, "added"),
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-sm",
    },
    {
      id: "contributor",
      label: "Contributor",
      header: "Contributor",
      defaultWidth: 110,
      minWidth: 104,
      maxWidth: 360,
      initialHeaderClassName: "max-w-48 whitespace-nowrap",
      initialCellClassName: "max-w-48",
      cellClassName: "text-sm",
    },
  ];

  if (showActionColumn) {
    columns.push({
      id: "actions",
      label: reservesEditActions ? "Actions" : "Tracker",
      header: reservesEditActions ? "Actions" : "Tracker",
      defaultWidth: 125,
      minWidth: 112,
      maxWidth: 360,
      align: "right",
      initialHeaderClassName: "whitespace-nowrap",
      cellClassName: "whitespace-nowrap text-right",
    });
  }

  const rows: JobTableGridRow[] = jobs.map((job) => {
    const trackedApplicationId = trackedApplicationByJobId.get(job.id);
    const jobEditAccess = editAccessByJobId.get(job.id);
    const cells: JobTableGridRow["cells"] = {
      position: (
        <>
          <h3>
            <Link
              href={`/jobs/${job.slug}`}
              className="line-clamp-2 text-sm font-medium leading-5 text-foreground hover:underline"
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
        </>
      ),
      institution: (
        <>
          <div className="font-medium">{job.university}</div>
          <div className="truncate text-xs leading-5 text-muted-foreground">
            {job.schoolDepartment || "Department not specified"}
          </div>
        </>
      ),
      region: job.region,
      track: (
        <Badge
          variant={job.tenureTrack === "tenure_track" ? "success" : "neutral"}
          className="whitespace-nowrap"
        >
          {titleize(job.tenureTrack)}
        </Badge>
      ),
      deadline: <JobDate value={job.deadline} fallback="Rolling" />,
      posted: <JobDate value={job.postedOn} fallback="Not provided" />,
      added: <JobDate value={job.createdAt} fallback="Not available" />,
      contributor: job.submitterName ? (
        <span className="line-clamp-2" title={job.submitterName}>
          {job.submitterName}
        </span>
      ) : (
        <span aria-label="No contributor listed" className="text-muted-foreground">
          —
        </span>
      ),
    };

    if (showActionColumn) {
      cells.actions = personalizeActions ? (
        <Suspense fallback={<JobActionsLoading positionName={job.positionName} />}>
          <PersonalizedJobActions
            job={job}
            jobs={jobs}
            listingPath={listingPath}
            showTrackerAction={showTrackerAction}
          />
        </Suspense>
      ) : (
        <JobActions
          currentUser={currentUser}
          job={job}
          jobEditAccess={jobEditAccess}
          listingPath={listingPath}
          showTrackerAction={showTrackerAction}
          trackedApplicationId={trackedApplicationId}
        />
      );
    }

    return {
      id: job.id,
      testId: `job-row-${job.id}`,
      cells,
    };
  });

  return (
    <div className="grid gap-3">
      <JobTableGrid caption={caption} columns={columns} rows={rows} />
    </div>
  );
}

function JobActionsLoading({ positionName }: { positionName: string }) {
  return (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`Loading actions for ${positionName}`}
        disabled
      >
        Loading…
      </Button>
    </div>
  );
}

const loadJobTablePersonalization = cache(async (jobs: PublicJobRecord[]) => {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return {
      currentUser: undefined,
      editAccessByJobId: new Map<string, JobEditAccess>(),
      trackedApplicationByJobId: new Map<string, string>(),
    };
  }

  const jobIds = jobs.map((job) => job.id);
  const [trackedApplications, editAccess] = await Promise.all([
    listTrackedPublicApplicationsForUser(currentUser.id, jobIds),
    listPublicJobEditAccessForUser(currentUser.id, jobIds),
  ]);
  return {
    currentUser,
    editAccessByJobId: new Map(editAccess.map((access) => [access.jobId, access])),
    trackedApplicationByJobId: new Map(
      trackedApplications.map((application) => [application.jobId, application.applicationId]),
    ),
  };
});

async function PersonalizedJobActions({
  job,
  jobs,
  listingPath,
  showTrackerAction,
}: {
  job: PublicJobRecord;
  jobs: PublicJobRecord[];
  listingPath: string;
  showTrackerAction: boolean;
}) {
  const { currentUser, editAccessByJobId, trackedApplicationByJobId } =
    await loadJobTablePersonalization(jobs);
  return (
    <JobActions
      currentUser={currentUser}
      job={job}
      jobEditAccess={editAccessByJobId.get(job.id)}
      listingPath={listingPath}
      showTrackerAction={showTrackerAction}
      trackedApplicationId={trackedApplicationByJobId.get(job.id)}
    />
  );
}

function JobActions({
  currentUser,
  job,
  jobEditAccess,
  listingPath,
  showTrackerAction,
  trackedApplicationId,
}: {
  currentUser?: PublicUser;
  job: PublicJobRecord;
  jobEditAccess?: JobEditAccess;
  listingPath: string;
  showTrackerAction: boolean;
  trackedApplicationId?: string;
}) {
  const hasEditAction = Boolean(jobEditAccess);
  const editTooltipId = `job-${job.id}-edit-action-tooltip`;

  return (
    <div
      role="group"
      aria-label={
        hasEditAction
          ? `Actions for ${job.positionName}`
          : `Tracker action for ${job.positionName}`
      }
      className="inline-flex flex-nowrap justify-end"
    >
      {jobEditAccess ? (
        <div className="group/action relative inline-flex">
          <Button
            asChild
            variant="outline"
            size="sm"
            className={cn(
              jobActionControlClassName,
              showTrackerAction && "rounded-r-none",
            )}
          >
            <Link
              href={getJobEditHref(jobEditAccess)}
              aria-label={`Edit ${job.positionName}`}
              aria-describedby={editTooltipId}
            >
              <Pencil aria-hidden="true" className="h-4 w-4" />
            </Link>
          </Button>
          <JobActionTooltip id={editTooltipId} label="Edit listing" />
        </div>
      ) : null}
      {showTrackerAction ? (
        <TrackerAction
          connected={hasEditAction}
          currentUser={currentUser}
          jobId={job.id}
          listingPath={listingPath}
          returnTo={`/jobs/${job.slug}`}
          seasonSlug={job.seasonSlug}
          trackedApplicationId={trackedApplicationId}
        />
      ) : null}
    </div>
  );
}

const jobActionControlClassName =
  "relative h-9 w-9 shrink-0 px-0 focus-visible:z-10";

function JobActionTooltip({
  align = "center",
  id,
  label,
}: {
  align?: "center" | "right";
  id: string;
  label: string;
}) {
  return (
    <span
      id={id}
      role="tooltip"
      className={cn(
        "pointer-events-none invisible absolute bottom-full z-30 mb-2 whitespace-nowrap rounded-md bg-foreground px-2 py-1.5 text-xs font-medium leading-none text-background opacity-0 shadow-md transition-opacity group-hover/action:visible group-hover/action:opacity-100 group-focus-within/action:visible group-focus-within/action:opacity-100",
        align === "right" ? "right-0" : "left-1/2 -translate-x-1/2",
      )}
    >
      {label}
    </span>
  );
}

function JobDate({ value, fallback }: { value: string; fallback: string }) {
  if (!value) {
    return fallback;
  }

  return <time dateTime={value}>{formatDate(value.slice(0, 10))}</time>;
}

function getColumnAriaSort(
  sort: JobSort,
  field: JobSortKey,
): "ascending" | "descending" | undefined {
  if (sort.key !== field) {
    return undefined;
  }
  return sort.direction === "asc" ? "ascending" : "descending";
}

function TrackerAction({
  connected,
  currentUser,
  jobId,
  listingPath,
  returnTo,
  seasonSlug,
  trackedApplicationId,
}: {
  connected: boolean;
  currentUser?: PublicUser;
  jobId: string;
  listingPath: string;
  returnTo: string;
  seasonSlug: string;
  trackedApplicationId?: string;
}) {
  const tooltipId = `job-${jobId}-tracker-action-tooltip`;
  const controlClassName = cn(
    jobActionControlClassName,
    connected && "-ml-px rounded-l-none",
  );

  if (trackedApplicationId) {
    return (
      <div className="group/action relative inline-flex">
        <Button
          asChild
          variant="secondary"
          size="sm"
          className={cn(controlClassName, "border border-input")}
        >
          <Link
            href={`/dashboard/tracker/${trackedApplicationId}?season=${encodeURIComponent(seasonSlug)}`}
            aria-label="Added"
            aria-describedby={tooltipId}
          >
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          </Link>
        </Button>
        <JobActionTooltip id={tooltipId} label="Open tracker" align="right" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="group/action relative inline-flex">
        <Button asChild variant="outline" size="sm" className={controlClassName}>
          <Link
            href={`/sign-in?returnTo=${encodeURIComponent(returnTo)}`}
            aria-label="Sign in to track"
            aria-describedby={tooltipId}
          >
            <LogIn aria-hidden="true" className="h-4 w-4" />
          </Link>
        </Button>
        <JobActionTooltip id={tooltipId} label="Sign in to track" align="right" />
      </div>
    );
  }

  return (
    <div className="group/action relative inline-flex">
      <form action={trackPublicJobFromListingAction} className="inline-flex">
        <input type="hidden" name="jobId" value={jobId} />
        <input type="hidden" name="listingPath" value={listingPath} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className={controlClassName}
          aria-label="Track"
          aria-describedby={tooltipId}
        >
          <ListPlus aria-hidden="true" className="h-4 w-4" />
        </Button>
      </form>
      <JobActionTooltip id={tooltipId} label="Add to tracker" align="right" />
    </div>
  );
}

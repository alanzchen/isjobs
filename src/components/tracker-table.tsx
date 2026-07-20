import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { TrackerJobAvailability } from "@/components/tracker-job-availability";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ApplicationRecord } from "@/lib/db/types";
import type { TrackerTitlePreference } from "@/lib/domain-values";
import { getApplicationDisplayTitles } from "@/lib/tracker-board";
import { formatDate, titleize } from "@/lib/utils";

export function TrackerTable({
  applications,
  seasonLabel,
  seasonSlug,
  titlePreference,
}: {
  applications: ApplicationRecord[];
  seasonLabel: string;
  seasonSlug: string;
  titlePreference: TrackerTitlePreference;
}) {
  return (
    <div className="sm:overflow-hidden sm:rounded-md sm:border sm:bg-card">
      <Table data-testid="tracker-table" className="block sm:table">
        <caption className="sr-only">{seasonLabel} tracked opportunities</caption>
        <TableHeader className="hidden sm:table-header-group">
          <TableRow>
            <TableHead>Opportunity</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Deadline</TableHead>
            <TableHead>Notes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="block sm:table-row-group">
          {applications.map((application) => {
            const { primaryTitle, secondaryTitle } = getApplicationDisplayTitles(
              application,
              titlePreference,
            );
            return (
              <TableRow
                key={application.id}
                data-testid={`tracker-table-row-${application.id}`}
                className="mb-3 grid rounded-md border bg-card p-4 shadow-sm last:mb-0 sm:mb-0 sm:table-row sm:rounded-none sm:border-x-0 sm:border-t-0 sm:bg-transparent sm:p-0 sm:shadow-none"
              >
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <div className="font-medium">
                    <Link
                      href={`/dashboard/tracker/${application.id}?season=${encodeURIComponent(application.seasonSlug || seasonSlug)}`}
                      className="line-clamp-2 text-base font-semibold leading-6 hover:underline sm:text-sm sm:font-medium sm:leading-5"
                    >
                      {primaryTitle}
                    </Link>
                  </div>
                  <div className="mt-1 text-sm leading-5 text-muted-foreground sm:mt-0 sm:text-xs">
                    {secondaryTitle}
                  </div>
                  <div className="mt-1 hidden flex-wrap items-center gap-2 sm:flex">
                    <Badge variant="neutral">{application.job ? "Public database" : "External"}</Badge>
                    <TrackerJobAvailability status={application.job?.status} />
                    {application.job?.status === "published" ? (
                      <Link href={`/jobs/${application.job.slug}`} className="text-xs text-primary hover:underline">
                        Public post
                      </Link>
                    ) : null}
                  </div>
                  <div
                    data-testid={`tracker-mobile-summary-${application.id}`}
                    className="mt-4 flex flex-wrap items-center gap-2 sm:hidden"
                  >
                    <Badge variant={statusBadgeVariant(application.status)}>
                      <span className="sr-only">Status: </span>
                      {titleize(application.status)}
                    </Badge>
                    <Badge variant={application.priority === "high" ? "warning" : "neutral"}>
                      {titleize(application.priority)} priority
                    </Badge>
                    <TrackerJobAvailability status={application.job?.status} />
                    <span className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-muted-foreground">
                      <CalendarDays className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Deadline: </span>
                      {formatShortDate(application.deadline)}
                    </span>
                  </div>
                  {application.notes ? (
                    <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted-foreground sm:hidden">
                      {application.notes}
                    </p>
                  ) : null}
                </TableCell>
                <ResponsiveTrackerCell label="Status">
                  <Badge variant="blue">{titleize(application.status)}</Badge>
                </ResponsiveTrackerCell>
                <ResponsiveTrackerCell label="Priority">
                  {titleize(application.priority)}
                </ResponsiveTrackerCell>
                <ResponsiveTrackerCell label="Deadline">
                  {formatDate(application.deadline)}
                </ResponsiveTrackerCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell sm:max-w-xs sm:truncate sm:px-3 sm:py-2 sm:text-sm">
                  <span className="sm:inline sm:line-clamp-none">{application.notes || "—"}</span>
                </TableCell>
              </TableRow>
            );
          })}
          {applications.length === 0 ? (
            <TableRow className="block sm:table-row">
              <TableCell colSpan={5} className="block py-10 text-center text-muted-foreground sm:table-cell">
                No opportunities in your {seasonLabel} tracker yet.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}

function ResponsiveTrackerCell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <TableCell className="hidden sm:table-cell sm:px-3 sm:py-2 sm:text-sm">
      <span className="sr-only">{label}: </span>
      <span className="whitespace-nowrap">{children}</span>
    </TableCell>
  );
}

function formatShortDate(value: string): string {
  if (!value) return "Rolling";
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(date);
}

function statusBadgeVariant(status: ApplicationRecord["status"]): "blue" | "neutral" | "success" {
  if (["interview", "campus_visit", "offer", "accepted"].includes(status)) {
    return "success";
  }
  if (["applied", "screening"].includes(status)) {
    return "blue";
  }
  return "neutral";
}

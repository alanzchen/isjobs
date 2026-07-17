import Link from "next/link";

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
    <div className="overflow-hidden rounded-md border bg-card">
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
        <TableBody className="block divide-y sm:table-row-group sm:divide-y-0">
          {applications.map((application) => {
            const { primaryTitle, secondaryTitle } = getApplicationDisplayTitles(
              application,
              titlePreference,
            );
            return (
              <TableRow
                key={application.id}
                data-testid={`tracker-table-row-${application.id}`}
                className="grid gap-3 p-3 sm:table-row sm:p-0"
              >
                <TableCell className="block p-0 sm:table-cell sm:px-3 sm:py-2">
                  <div className="font-medium">
                    <Link
                      href={`/dashboard/tracker/${application.id}?season=${encodeURIComponent(application.seasonSlug || seasonSlug)}`}
                      className="line-clamp-2 text-sm font-semibold leading-5 hover:underline sm:font-medium"
                    >
                      {primaryTitle}
                    </Link>
                  </div>
                  <div className="text-xs leading-5 text-muted-foreground">
                    {secondaryTitle}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{application.job ? "Public database" : "External"}</Badge>
                    {application.job?.status === "published" ? (
                      <Link href={`/jobs/${application.job.slug}`} className="text-xs text-primary hover:underline">
                        Public post
                      </Link>
                    ) : null}
                  </div>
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
                <TableCell className="block p-0 text-xs text-muted-foreground sm:table-cell sm:max-w-xs sm:truncate sm:px-3 sm:py-2 sm:text-sm">
                  <span className="mr-3 font-semibold uppercase text-muted-foreground sm:hidden">Notes: </span>
                  <span className="line-clamp-3 sm:inline sm:line-clamp-none">{application.notes || "—"}</span>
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
    <TableCell className="flex items-center justify-between gap-3 p-0 text-xs sm:table-cell sm:px-3 sm:py-2 sm:text-sm">
      <span className="font-semibold uppercase text-muted-foreground sm:hidden">{label}: </span>
      <span className="sm:whitespace-nowrap">{children}</span>
    </TableCell>
  );
}

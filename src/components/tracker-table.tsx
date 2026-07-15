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
import { formatDate, titleize } from "@/lib/utils";

export function TrackerTable({ applications }: { applications: ApplicationRecord[] }) {
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <div data-testid="mobile-tracker-table-list" className="divide-y sm:hidden">
        {applications.map((application) => (
          <article
            key={application.id}
            data-testid={`mobile-tracker-table-card-${application.id}`}
            className="grid gap-3 p-3"
          >
            <div className="min-w-0">
              <Link
                href={`/dashboard/tracker/${application.id}`}
                className="line-clamp-2 text-sm font-semibold leading-5 hover:underline"
              >
                {application.job?.positionName || application.externalTitle}
              </Link>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {application.job?.university || application.externalOrganization || "External opportunity"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge variant="neutral">{application.job ? "Public database" : "External"}</Badge>
                <Badge variant="blue">{titleize(application.status)}</Badge>
                {application.job?.status === "published" ? (
                  <Link href={`/jobs/${application.job.slug}`} className="text-xs text-primary hover:underline">
                    Public post
                  </Link>
                ) : null}
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Priority</dt>
                <dd className="mt-0.5">{titleize(application.priority)}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-muted-foreground">Deadline</dt>
                <dd className="mt-0.5">{formatDate(application.deadline)}</dd>
              </div>
            </dl>

            {application.notes ? (
              <p className="line-clamp-3 text-xs leading-5 text-muted-foreground">{application.notes}</p>
            ) : null}
          </article>
        ))}
        {applications.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            No tracked opportunities yet.
          </div>
        ) : null}
      </div>

      <div className="hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Opportunity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {applications.map((application) => (
              <TableRow key={application.id}>
                <TableCell>
                  <div className="font-medium">
                    <Link href={`/dashboard/tracker/${application.id}`} className="hover:underline">
                      {application.job?.positionName || application.externalTitle}
                    </Link>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {application.job?.university || application.externalOrganization || "External opportunity"}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">
                      {application.job ? "Public database" : "External"}
                    </Badge>
                    {application.job?.status === "published" ? (
                      <Link
                        href={`/jobs/${application.job.slug}`}
                        className="text-xs text-primary hover:underline"
                      >
                        Public post
                      </Link>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="blue">{titleize(application.status)}</Badge>
                </TableCell>
                <TableCell>{titleize(application.priority)}</TableCell>
                <TableCell>{formatDate(application.deadline)}</TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{application.notes}</TableCell>
              </TableRow>
            ))}
            {applications.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  No tracked opportunities yet.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

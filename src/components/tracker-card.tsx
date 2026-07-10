import Link from "next/link";
import { forwardRef } from "react";

import { Badge } from "@/components/ui/badge";
import type { ApplicationRecord } from "@/lib/db/types";
import { getApplicationOrganization, getApplicationTitle } from "@/lib/tracker-board";
import { cn, formatDate, titleize } from "@/lib/utils";

export const TrackerCard = forwardRef<HTMLDivElement, TrackerCardProps>(function TrackerCard({
  application,
  isDragging = false,
}, ref) {
  return (
    <div
      ref={ref}
      data-testid={`tracker-card-${application.id}`}
      className={cn(
        "cursor-grab rounded-md border bg-background p-3 shadow-sm transition hover:border-primary/40 active:cursor-grabbing",
        isDragging && "opacity-50 ring-2 ring-ring",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/dashboard/tracker/${application.id}`}
            className="line-clamp-2 text-sm font-semibold leading-snug hover:underline"
          >
            {getApplicationTitle(application)}
          </Link>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {getApplicationOrganization(application)}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">{application.job ? "Public database" : "External"}</Badge>
        <Badge variant="blue">{titleize(application.status)}</Badge>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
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
        <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">{application.notes}</p>
      ) : null}
    </div>
  );
});

type TrackerCardProps = {
  application: ApplicationRecord;
  isDragging?: boolean;
};

import Link from "next/link";
import { forwardRef } from "react";
import { GripVertical } from "lucide-react";

import { TrackerJobAvailability } from "@/components/tracker-job-availability";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import type { ApplicationRecord } from "@/lib/db/types";
import {
  applicationStatuses,
  type ApplicationStatus,
  type TrackerTitlePreference,
} from "@/lib/domain-values";
import { getApplicationDisplayTitles } from "@/lib/tracker-board";
import { cn, formatDate, titleize } from "@/lib/utils";

export const TrackerCard = forwardRef<HTMLDivElement, TrackerCardProps>(function TrackerCard({
  application,
  dragHandleRef,
  isDragPreview = false,
  isDragging = false,
  isPending = false,
  onStatusChange,
  statusDisabled = false,
  seasonSlug,
  titlePreference,
}, ref) {
  const { primaryTitle, secondaryTitle } = getApplicationDisplayTitles(
    application,
    titlePreference,
  );
  return (
    <div
      ref={ref}
      aria-hidden={isDragPreview || undefined}
      aria-busy={isPending || undefined}
      data-testid={`tracker-card-${application.id}${isDragPreview ? "-drag-preview" : ""}`}
      inert={isDragPreview || undefined}
      className={cn(
        "min-w-0 rounded-md border bg-background p-3 shadow-sm transition hover:border-primary/40",
        isDragPreview && "pointer-events-none",
        isDragging && "opacity-50 ring-2 ring-ring",
        isPending &&
          "animate-tracker-card-pending motion-reduce:animate-none motion-reduce:opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/dashboard/tracker/${application.id}?season=${encodeURIComponent(application.seasonSlug || seasonSlug)}`}
            className="line-clamp-2 text-base font-semibold leading-snug hover:underline sm:text-sm"
          >
            {primaryTitle}
          </Link>
          <p className="mt-1 truncate text-sm text-muted-foreground sm:text-xs">
            {secondaryTitle}
          </p>
        </div>
        {dragHandleRef || isDragPreview ? (
          <button
            ref={dragHandleRef ? (element) => dragHandleRef(element) : undefined}
            type="button"
            aria-label={`Move ${primaryTitle}`}
            disabled={isPending}
            className="inline-flex h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-wait disabled:opacity-60 sm:h-8 sm:w-8"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge variant="neutral">{application.job ? "Public database" : "External"}</Badge>
        <TrackerJobAvailability status={application.job?.status} />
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

      {onStatusChange || isDragPreview ? (
        <div className="mt-3 border-t pt-3">
          <label
            htmlFor={`tracker-status-${application.id}${isDragPreview ? "-drag-preview" : ""}`}
            className="sr-only"
          >
            Change status for {primaryTitle}
          </label>
          <Select
            id={`tracker-status-${application.id}${isDragPreview ? "-drag-preview" : ""}`}
            value={application.status}
            disabled={statusDisabled || isDragPreview}
            onChange={(event) =>
              onStatusChange?.(event.currentTarget.value as ApplicationStatus)
            }
            className="h-11 text-base sm:h-8 sm:text-xs"
          >
            {applicationStatuses.map((status) => (
              <option key={status} value={status}>
                {titleize(status)}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
    </div>
  );
});

type TrackerCardProps = {
  application: ApplicationRecord;
  dragHandleRef?: (element: Element | null) => void;
  isDragPreview?: boolean;
  isDragging?: boolean;
  isPending?: boolean;
  onStatusChange?: (status: ApplicationStatus) => void;
  statusDisabled?: boolean;
  seasonSlug: string;
  titlePreference: TrackerTitlePreference;
};

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { JobResultsLink } from "@/components/job-results-navigation";
import { TableHead } from "@/components/ui/table";
import {
  nextJobSort,
  type JobSort,
  type JobSortKey,
  type SortDirection,
} from "@/lib/job-sort";
import { cn } from "@/lib/utils";

const dateSortLabels: Record<JobSortKey, string> = {
  deadline: "Deadline",
  posted: "Job posted",
  added: "Added to IS Jobs",
};

export function JobDateSortControls({
  sort,
  links,
  className,
}: {
  sort: JobSort;
  links: Record<JobSortKey, string>;
  className?: string;
}) {
  return (
    <nav aria-label="Sort job openings by date" className={cn("rounded-md border bg-card p-2", className)}>
      <p className="px-1 pb-1 text-xs font-semibold uppercase text-muted-foreground">Sort by</p>
      <div className="grid grid-cols-3 gap-1">
        {(["deadline", "posted", "added"] as const).map((field) => {
          const active = sort.key === field;
          const nextSort = nextJobSort(sort, field);
          return (
            <JobResultsLink
              key={field}
              href={links[field]}
              aria-label={sortLinkLabel(dateSortLabels[field], sort, nextSort, active)}
              className={cn(
                "flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-md px-2 py-2 text-center text-xs font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground",
              )}
            >
              <span className="min-w-0 leading-4">{dateSortLabels[field]}</span>
              <SortIcon active={active} direction={sort.direction} />
            </JobResultsLink>
          );
        })}
      </div>
    </nav>
  );
}

export function JobDateTableHead({
  field,
  label,
  accessibleLabel = label,
  sort,
  href,
  className,
}: {
  field: JobSortKey;
  label: string;
  accessibleLabel?: string;
  sort: JobSort;
  href?: string;
  className?: string;
}) {
  const active = sort.key === field;

  return (
    <TableHead
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
      className={cn("whitespace-nowrap", className)}
    >
      <JobDateTableHeadContent
        field={field}
        label={label}
        accessibleLabel={accessibleLabel}
        sort={sort}
        href={href}
      />
    </TableHead>
  );
}

export function JobDateTableHeadContent({
  field,
  label,
  accessibleLabel = label,
  sort,
  href,
}: {
  field: JobSortKey;
  label: string;
  accessibleLabel?: string;
  sort: JobSort;
  href?: string;
}) {
  const active = sort.key === field;
  const nextSort = nextJobSort(sort, field);
  const content = (
    <>
      <span className="min-w-0 truncate">{label}</span>
      {href || active ? <SortIcon active={active} direction={sort.direction} /> : null}
    </>
  );

  return href ? (
    <JobResultsLink
      href={href}
      aria-label={sortLinkLabel(accessibleLabel, sort, nextSort, active)}
      className="inline-flex min-h-9 min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {content}
    </JobResultsLink>
  ) : (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-hidden">
      {content}
    </span>
  );
}

function SortIcon({ active, direction }: { active: boolean; direction: SortDirection }) {
  const Icon = active ? (direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

function sortLinkLabel(
  label: string,
  currentSort: JobSort,
  nextSort: JobSort,
  active: boolean,
): string {
  const nextDirection = directionLabel(nextSort.direction);
  if (!active) {
    return `Sort by ${label}, ${nextDirection}`;
  }
  return `${label}, currently ${directionLabel(currentSort.direction)}; sort ${nextDirection}`;
}

function directionLabel(direction: SortDirection): string {
  return direction === "asc" ? "ascending" : "descending";
}

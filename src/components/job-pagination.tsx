import { JobResultsLink } from "@/components/job-results-navigation";
import { Button } from "@/components/ui/button";
import { buildJobPageHref, type NormalizedJobFilters } from "@/lib/job-filter-utils";
import { seasonJobsDefaultSort, type JobSort } from "@/lib/job-sort";

export function JobPagination({
  basePath,
  filters,
  currentPage,
  totalCount,
  pageSize,
  sort = seasonJobsDefaultSort,
  defaultSort = seasonJobsDefaultSort,
}: {
  basePath?: string;
  filters: NormalizedJobFilters;
  currentPage: number;
  totalCount: number;
  pageSize: number;
  sort?: JobSort;
  defaultSort?: JobSort;
}) {
  if (pageSize <= 0) return null;

  const totalPages = Math.ceil(totalCount / pageSize);
  if (totalPages <= 1) return null;

  const previousHref = buildJobPageHref(
    filters,
    currentPage - 1,
    basePath,
    sort,
    defaultSort,
  );
  const nextHref = buildJobPageHref(
    filters,
    currentPage + 1,
    basePath,
    sort,
    defaultSort,
  );

  return (
    <nav aria-label="Job results pages" className="mt-4 flex items-center justify-between gap-3">
      <div>
        {currentPage > 1 ? (
          <Button asChild variant="outline" size="sm">
            <JobResultsLink href={previousHref} rel="prev">
              Previous
            </JobResultsLink>
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages}
      </p>
      <div>
        {currentPage < totalPages ? (
          <Button asChild variant="outline" size="sm">
            <JobResultsLink href={nextHref} rel="next">
              Next
            </JobResultsLink>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}

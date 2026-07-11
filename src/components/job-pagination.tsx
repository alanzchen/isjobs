import Link from "next/link";

import { Button } from "@/components/ui/button";
import { buildJobPageHref, type NormalizedJobFilters } from "@/lib/job-filter-utils";

export function JobPagination({
  basePath,
  filters,
  currentPage,
  totalCount,
  pageSize,
}: {
  basePath?: string;
  filters: NormalizedJobFilters;
  currentPage: number;
  totalCount: number;
  pageSize: number;
}) {
  if (pageSize <= 0) return null;

  const totalPages = Math.ceil(totalCount / pageSize);
  if (totalPages <= 1) return null;

  const previousHref = buildJobPageHref(filters, currentPage - 1, basePath);
  const nextHref = buildJobPageHref(filters, currentPage + 1, basePath);

  return (
    <nav aria-label="Job results pages" className="mt-4 flex items-center justify-between gap-3">
      <div>
        {currentPage > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link href={previousHref} rel="prev">
              Previous
            </Link>
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Page {currentPage} of {totalPages}
      </p>
      <div>
        {currentPage < totalPages ? (
          <Button asChild variant="outline" size="sm">
            <Link href={nextHref} rel="next">
              Next
            </Link>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}

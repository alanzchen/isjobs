import Link from "next/link";

import { Button } from "@/components/ui/button";

export function UniversityPagination({
  ariaLabel,
  basePath,
  currentPage,
  pageSize,
  query = {},
  totalCount,
}: {
  ariaLabel: string;
  basePath: string;
  currentPage: number;
  pageSize: number;
  query?: Record<string, string>;
  totalCount: number;
}) {
  const totalPages = Math.ceil(totalCount / pageSize);
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={ariaLabel}
      className="mt-4 flex items-center justify-between gap-3"
    >
      <div>
        {currentPage > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link
              href={universityPageHref(basePath, currentPage - 1, query)}
              prefetch={false}
              rel="prev"
            >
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
            <Link
              href={universityPageHref(basePath, currentPage + 1, query)}
              prefetch={false}
              rel="next"
            >
              Next
            </Link>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}

export function universityPageHref(
  basePath: string,
  page: number,
  query: Record<string, string> = {},
): string {
  const url = new URL(basePath, "https://isjobs.invalid");
  for (const [name, value] of Object.entries(query)) {
    if (value) url.searchParams.set(name, value);
  }
  url.searchParams.delete("page");
  if (page > 1) url.searchParams.set("page", String(page));
  const queryString = url.searchParams.toString();
  return `${url.pathname}${queryString ? `?${queryString}` : ""}`;
}

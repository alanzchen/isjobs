import Link from "next/link";

import { Button } from "@/components/ui/button";

export function CollectionPagination({
  basePath,
  currentPage,
  hasNextPage,
}: {
  basePath: string;
  currentPage: number;
  hasNextPage: boolean;
}) {
  if (currentPage === 1 && !hasNextPage) return null;

  return (
    <nav aria-label="Collection pagination" className="flex items-center justify-between gap-3">
      {currentPage > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={pageHref(basePath, currentPage - 1)}>Previous</Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          Previous
        </Button>
      )}
      <span className="text-sm text-muted-foreground">Page {currentPage}</span>
      {hasNextPage ? (
        <Button asChild variant="outline" size="sm">
          <Link href={pageHref(basePath, currentPage + 1)}>Next</Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          Next
        </Button>
      )}
    </nav>
  );
}

function pageHref(basePath: string, page: number): string {
  return page === 1 ? basePath : `${basePath}?page=${page}`;
}

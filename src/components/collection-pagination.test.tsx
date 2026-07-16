import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CollectionPagination } from "@/components/collection-pagination";

describe("CollectionPagination", () => {
  it("links adjacent pages and keeps the first page URL canonical", () => {
    render(
      <CollectionPagination
        basePath="/dashboard/tracker"
        currentPage={2}
        hasNextPage
      />,
    );

    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/dashboard/tracker",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/dashboard/tracker?page=3",
    );
    expect(screen.getByText("Page 2")).toBeInTheDocument();
  });

  it("renders nothing for a single page", () => {
    const { container } = render(
      <CollectionPagination
        basePath="/dashboard/tracker"
        currentPage={1}
        hasNextPage={false}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("preserves ordered query parameters while keeping page one canonical", () => {
    render(
      <CollectionPagination
        basePath="/dashboard/submissions"
        currentPage={2}
        hasNextPage
        query={{ sort: "posted", direction: "asc" }}
      />,
    );

    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/dashboard/submissions?sort=posted&direction=asc",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/dashboard/submissions?sort=posted&direction=asc&page=3",
    );
  });

  it("preserves collection filters while changing pages", () => {
    render(
      <CollectionPagination
        basePath="/moderation/jobs?q=security&status=archived"
        currentPage={2}
        hasNextPage
      />,
    );

    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/moderation/jobs?q=security&status=archived",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/moderation/jobs?q=security&status=archived&page=3",
    );
  });
});

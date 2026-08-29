import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobPagination } from "@/components/job-pagination";
import type { NormalizedJobFilters } from "@/lib/job-filter-utils";

const filters: NormalizedJobFilters = {
  q: "ai",
  types: ["Assistant Professor"],
  regions: ["Europe"],
  tenureTracks: ["tenure_track"],
};

describe("JobPagination", () => {
  it("shows the current page and keeps the recently-added season default canonical", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        currentPage={2}
        totalCount={620}
        pageSize={50}
      />,
    );

    expect(screen.getByRole("navigation", { name: "Job results pages" })).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 13")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&page=3",
    );
  });

  it("preserves a nondefault date sort across pages", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        sort={{ key: "posted", direction: "desc" }}
        currentPage={2}
        totalCount={150}
        pageSize={50}
      />,
    );

    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=posted&direction=desc",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=posted&direction=desc&page=3",
    );
  });

  it("preserves the deadline show-past opt-out across pages", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={{ ...filters, showPastDeadlines: true }}
        sort={{ key: "deadline", direction: "asc" }}
        currentPage={2}
        totalCount={150}
        pageSize={50}
      />,
    );

    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=deadline&direction=asc&showPastDeadlines=true",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/seasons/2023?q=ai&type=Assistant+Professor&region=Europe&tenureTrack=tenure_track&sort=deadline&direction=asc&showPastDeadlines=true&page=3",
    );
  });

  it("renders no navigation for a single page of results", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        currentPage={1}
        totalCount={50}
        pageSize={50}
      />,
    );

    expect(screen.queryByRole("navigation", { name: "Job results pages" })).not.toBeInTheDocument();
  });

  it.each([0, -1])("renders no navigation when page size is %s", (pageSize) => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        currentPage={1}
        totalCount={50}
        pageSize={pageSize}
      />,
    );

    expect(screen.queryByRole("navigation", { name: "Job results pages" })).not.toBeInTheDocument();
  });

  it("omits the Previous link on the first page", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        currentPage={1}
        totalCount={100}
        pageSize={50}
      />,
    );

    expect(screen.queryByRole("link", { name: "Previous" })).not.toBeInTheDocument();
  });

  it("omits the Next link on the last page", () => {
    render(
      <JobPagination
        basePath="/seasons/2023"
        filters={filters}
        currentPage={2}
        totalCount={100}
        pageSize={50}
      />,
    );

    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });
});

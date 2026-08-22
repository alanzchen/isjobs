import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomePageContent, HomePageFallback } from "@/app/page";
import type { SeasonRecord } from "@/lib/db/types";
import type { JobSort } from "@/lib/job-sort";
import { listPublicHomepageJobs, listPublicSeasons } from "@/lib/public-data";

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

vi.mock("@/components/job-table", () => ({
  JobTable: ({
    caption,
    emptyState,
    personalizeActions,
    sort,
  }: {
    caption?: string;
    emptyState?: { title: string };
    personalizeActions?: boolean;
    sort?: JobSort;
  }) => (
    <div
      data-testid="job-table"
      data-caption={caption}
      data-empty-title={emptyState?.title}
      data-personalize-actions={String(personalizeActions)}
      data-sort={JSON.stringify(sort)}
    />
  ),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/queries", () => ({
  listPublicJobEditAccessForUser: vi.fn(async () => []),
  listTrackedPublicApplicationsForUser: vi.fn(async () => []),
}));

vi.mock("@/lib/public-data", () => ({
  deferPublicDataToRequestWhenDatabaseUnavailable: vi.fn(async () => undefined),
  listPublicHomepageJobs: vi.fn(async () => []),
  listPublicSeasons: vi.fn(async () => [season]),
  resolvePublicCurrentSeason: vi.fn(() => season),
}));

const season: SeasonRecord = {
  id: "season_2025",
  slug: "2025",
  name: "2025 Job Market",
  startsOn: "2025-06-01",
  endsOn: "2026-05-31",
  description: "",
  archiveNote: "",
  maintainers: [],
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

describe("HomePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the current season from one season load before loading its jobs", async () => {
    render(await HomePageContent());

    expect(listPublicSeasons).toHaveBeenCalledOnce();
    expect(listPublicHomepageJobs).toHaveBeenCalledOnce();
    expect(listPublicHomepageJobs).toHaveBeenCalledWith("2025");
  });

  it("uses the product name as the hero heading", async () => {
    render(await HomePageContent());

    expect(screen.getByRole("heading", { level: 1, name: "IS Jobs" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", {
        level: 1,
        name: "2025 Job Market database and private application tracking.",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Recently added" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "A public database and a private workflow" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Search public jobs" }))
      .toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Contribute reliable listings" }))
      .toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Track applications privately" }))
      .toBeInTheDocument();
    expect(screen.getByText(/Automated suggestions wait for human moderation/i))
      .toBeInTheDocument();
    expect(screen.getByText("The latest current-season listings added to IS Jobs.")).toBeInTheDocument();
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-caption",
      "Recently added openings",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-sort",
      JSON.stringify({ key: "added", direction: "desc" }),
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-title",
      "No current-season openings yet.",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-personalize-actions",
      "true",
    );
    expect(screen.getByRole("link", { name: "Submit a job" })).toHaveAttribute(
      "href",
      "/jobs/new",
    );
  });

  it("keeps the substantial product introduction in the no-JavaScript fallback", () => {
    render(<HomePageFallback />);

    expect(
      screen.getByRole("heading", { level: 2, name: "A public database and a private workflow" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Search public jobs" }))
      .toBeInTheDocument();
    expect(screen.getByText(/Automated suggestions wait for human moderation/i))
      .toBeInTheDocument();
  });

  it("sizes the desktop season column to its content", async () => {
    render(await HomePageContent());

    const currentSeasonLink = screen.getByRole("link", {
      name: "2025-26, current season",
    });
    expect(currentSeasonLink).toHaveAttribute(
      "href",
      "/seasons/2025",
    );
    expect(currentSeasonLink).toHaveClass(
      "border-primary/50",
      "bg-primary/10",
      "text-primary",
    );
    expect(screen.queryByText("Current")).not.toBeInTheDocument();
    expect(screen.queryByText("2025 Job Market")).not.toBeInTheDocument();
    const seasonSidebar = screen.getByRole("complementary");
    expect(seasonSidebar.parentElement).toHaveClass(
      "lg:grid-cols-[minmax(0,1fr)_auto]",
    );
  });
});

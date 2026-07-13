import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import HomePage from "@/app/page";
import type { SeasonRecord } from "@/lib/db/types";

vi.mock("@/components/job-table", () => ({
  JobTable: ({
    caption,
    emptyState,
  }: {
    caption?: string;
    emptyState?: { title: string };
  }) => (
    <div
      data-testid="job-table"
      data-caption={caption}
      data-empty-title={emptyState?.title}
    />
  ),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/queries", () => ({
  getCurrentSeason: vi.fn(async () => season),
  listCurrentSeasonPublishedJobs: vi.fn(async () => []),
  listSeasons: vi.fn(async () => [season]),
  listTrackedPublicApplicationsForUser: vi.fn(async () => []),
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
  it("uses the product name as the hero heading", async () => {
    render(await HomePage());

    expect(screen.getByRole("heading", { level: 1, name: "IS Jobs" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", {
        level: 1,
        name: "2025 Job Market database and private application tracking.",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("job-table")).toHaveAttribute("data-caption", "Recent openings");
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-title",
      "No current-season openings yet.",
    );
    expect(screen.getByRole("link", { name: "Submit a job" })).toHaveAttribute(
      "href",
      "/jobs/new",
    );
  });
});

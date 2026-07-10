import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SeasonPage, { generateMetadata } from "@/app/seasons/[year]/page";
import type { SeasonRecord } from "@/lib/db/types";

vi.mock("@/components/job-filters", () => ({
  JobFilters: () => <div data-testid="job-filters" />,
}));

vi.mock("@/components/job-table", () => ({
  JobTable: () => <div data-testid="job-table" />,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/queries", () => ({
  getSeasonBySlug: vi.fn(async () => season),
  listPublishedJobsForSeason: vi.fn(async () => []),
  listSavedJobFiltersForUser: vi.fn(async () => []),
  listTrackedPublicApplicationsForUser: vi.fn(async () => []),
}));

const season: SeasonRecord = {
  id: "season_2026",
  slug: "2026",
  name: "2026 Job Market",
  startsOn: "2026-06-01",
  endsOn: "2027-05-31",
  description: "",
  archiveNote: "",
  maintainers: [],
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

describe("SeasonPage", () => {
  it("does not render the archive link beside the season title", async () => {
    render(
      await SeasonPage({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "2026 Job Market" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Archive" })).not.toBeInTheDocument();
  });

  it("uses the season name in page metadata", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ year: "2026" }) }),
    ).resolves.toMatchObject({
      title: "2026 Job Market",
      description: expect.stringContaining("2026 Job Market"),
    });
  });
});

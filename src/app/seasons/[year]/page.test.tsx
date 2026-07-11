import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SeasonPage, { generateMetadata } from "@/app/seasons/[year]/page";
import * as queries from "@/lib/db/queries";
import type { SeasonRecord } from "@/lib/db/types";
import type { PublicJobRecord } from "@/lib/public-records";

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
  listPublishedJobsForSeason: vi.fn(async () => jobs),
  listSavedJobFiltersForUser: vi.fn(async () => []),
  listTrackedPublicApplicationsForUser: vi.fn(async () => []),
  maximumPublicJobLimit: 1000,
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

const jobs = Array.from({ length: 620 }, (_, index): PublicJobRecord => ({
  id: `job_${index + 1}`,
  slug: `job-${index + 1}`,
  positionName: "Assistant Professor",
  university: "Example University",
  universityId: "university_1",
  schoolDepartment: "Information Systems",
  url: "https://example.edu/jobs",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
}));

describe("SeasonPage", () => {
  beforeEach(() => {
    vi.mocked(queries.getSeasonBySlug).mockResolvedValue(season);
    vi.mocked(queries.listPublishedJobsForSeason).mockResolvedValue(jobs);
    vi.mocked(queries.listPublishedJobsForSeason).mockClear();
  });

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

  it("renders all 620 historical jobs with preserved filters and an explicit maximum limit", async () => {
    render(
      await SeasonPage({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ q: "assistant", type: "Assistant Professor", region: "North America" }),
      }),
    );

    expect(
      screen.getByText("620 public openings for this season. Filter by field, institution, type, and region."),
    ).toBeInTheDocument();
    expect(queries.listPublishedJobsForSeason).toHaveBeenCalledWith("2026", {
      q: "assistant",
      types: ["Assistant Professor"],
      regions: ["North America"],
      limit: 1000,
    });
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

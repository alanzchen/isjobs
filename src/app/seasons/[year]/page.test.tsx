import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { generateMetadata, SeasonPageContent } from "@/app/seasons/[year]/page";
import { getCurrentUser } from "@/lib/auth";
import {
  listPublicJobEditAccessForUser,
  listTrackedPublicApplicationsForUser,
} from "@/lib/db/queries";
import * as publicData from "@/lib/public-data";
import type { PublicUser, SeasonRecord } from "@/lib/db/types";
import type { NormalizedJobFilters } from "@/lib/job-filter-utils";
import type { JobEditAccess } from "@/lib/job-edit-access";
import type { JobSort, JobSortKey } from "@/lib/job-sort";
import type { PublicJobRecord } from "@/lib/public-records";

vi.mock("@/components/job-filters", () => ({
  JobFilters: ({
    sort,
    defaultSort,
    showPastDeadlines,
  }: {
    sort?: JobSort;
    defaultSort?: JobSort;
    showPastDeadlines?: boolean;
  }) => (
    <div
      data-testid="job-filters"
      data-default-sort={JSON.stringify(defaultSort)}
      data-show-past-deadlines={String(showPastDeadlines)}
      data-sort={JSON.stringify(sort)}
    />
  ),
}));

vi.mock("@/components/job-table", () => ({
  JobTable: ({
    jobs: visibleJobs,
    caption,
    currentUser,
    editAccess,
    emptyState,
    personalizeActions,
    sort,
    sortLinks,
    trackedApplications,
  }: {
    jobs: PublicJobRecord[];
    caption?: string;
    currentUser?: PublicUser;
    editAccess?: readonly JobEditAccess[];
    emptyState?: {
      title: string;
      action?: { label: string; href: string };
    };
    personalizeActions?: boolean;
    sort?: JobSort;
    sortLinks?: Record<JobSortKey, string>;
    trackedApplications?: Array<{ jobId: string; applicationId: string }>;
  }) => (
    <div
      data-testid="job-table"
      data-job-count={visibleJobs.length}
      data-caption={caption}
      data-current-user-id={currentUser?.id}
      data-edit-access={JSON.stringify(editAccess)}
      data-empty-action-label={emptyState?.action?.label}
      data-empty-title={emptyState?.title}
      data-empty-action-href={emptyState?.action?.href}
      data-personalize-actions={String(personalizeActions)}
      data-sort={JSON.stringify(sort)}
      data-sort-links={JSON.stringify(sortLinks)}
      data-tracked-applications={JSON.stringify(trackedApplications)}
    />
  ),
}));

vi.mock("@/components/job-pagination", () => ({
  JobPagination: ({
    basePath,
    filters,
    currentPage,
    totalCount,
    pageSize,
    sort,
    defaultSort,
  }: {
    basePath: string;
    filters: NormalizedJobFilters;
    currentPage: number;
    totalCount: number;
    pageSize: number;
    sort: JobSort;
    defaultSort: JobSort;
  }) => (
    <div
      data-testid="job-pagination"
      data-base-path={basePath}
      data-default-sort={JSON.stringify(defaultSort)}
      data-filters={JSON.stringify(filters)}
      data-current-page={currentPage}
      data-total-count={totalCount}
      data-page-size={pageSize}
      data-sort={JSON.stringify(sort)}
    />
  ),
}));

vi.mock("@/components/job-results-navigation", () => ({
  JobResultsNavigationProvider: ({ children }: { children: ReactNode }) => (
    <div data-testid="job-results-navigation">{children}</div>
  ),
  JobResultsPendingRegion: ({ children }: { children: ReactNode }) => (
    <div data-testid="pending-job-results">{children}</div>
  ),
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/queries", () => ({
  listPublicJobEditAccessForUser: vi.fn(async () => []),
  listSavedJobFiltersForUser: vi.fn(async () => []),
  listTrackedPublicApplicationsForUser: vi.fn(async () => []),
  publicJobsPageSize: 50,
}));

vi.mock("@/lib/public-data", () => ({
  getPublicSeasonBySlug: vi.fn(async () => season),
  listPublicJobsPageForSeason: vi.fn(async () => ({
    jobs: jobs.slice(0, 50),
    totalCount: 620,
  })),
  listPublicSeasonModeratorNames: vi.fn(async () => []),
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
  applicationUrl: "",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "",
  deadlineIsPriority: false,
  postedOn: "2026-06-15",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
}));

describe("SeasonPage", () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);
    vi.mocked(listPublicJobEditAccessForUser).mockResolvedValue([]);
    vi.mocked(listTrackedPublicApplicationsForUser).mockResolvedValue([]);
    vi.mocked(publicData.getPublicSeasonBySlug).mockResolvedValue(season);
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({
      jobs: jobs.slice(0, 50),
      totalCount: 620,
    });
    vi.mocked(publicData.listPublicSeasonModeratorNames).mockResolvedValue([]);
    vi.mocked(listPublicJobEditAccessForUser).mockClear();
    vi.mocked(listTrackedPublicApplicationsForUser).mockClear();
    vi.mocked(publicData.listPublicJobsPageForSeason).mockClear();
  });

  it("does not render the archive link beside the season title", async () => {
    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "2026 Job Market" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Archive" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Submit a job" })).toHaveAttribute(
      "href",
      "/jobs/new",
    );
  });

  it("shows named moderators without the generic community credit or season description", async () => {
    vi.mocked(publicData.getPublicSeasonBySlug).mockResolvedValue({
      ...season,
      description: "Current Information Systems academic job market season.",
      maintainers: [
        {
          id: "maintainer_community",
          seasonId: season.id,
          name: "IS Jobs Community",
          affiliation: "",
          url: "https://example.test/community",
          displayOrder: 1,
          userId: null,
        },
        {
          id: "maintainer_maya",
          seasonId: season.id,
          name: "Maya Chen",
          affiliation: "Example University",
          url: "",
          displayOrder: 2,
          userId: "user_maya",
        },
      ],
    });
    vi.mocked(publicData.listPublicSeasonModeratorNames).mockResolvedValue([
      " IS JOBS COMMUNITY ",
      "Maya Chen",
      "Zoe Patel",
    ]);

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({}),
      }),
    );

    const creditLine = document.querySelector("#maintainers");
    expect(creditLine).toHaveTextContent(
      "2026 Job Market moderated by Maya Chen (Example University), Zoe Patel",
    );
    expect(creditLine).not.toHaveTextContent("maintained by");
    expect(creditLine).not.toHaveTextContent("IS Jobs Community");
    expect(screen.queryByText("Current Information Systems academic job market season.")).not.toBeInTheDocument();
    expect(creditLine?.textContent?.match(/Maya Chen/g)).toHaveLength(1);
    expect(publicData.listPublicSeasonModeratorNames).toHaveBeenCalledWith("2026");
  });

  it("dims only the current table within the shared results navigation boundary", async () => {
    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({}),
      }),
    );

    const navigationBoundary = screen.getByTestId("job-results-navigation");
    const pendingRegion = screen.getByTestId("pending-job-results");
    expect(navigationBoundary).toContainElement(screen.getByTestId("job-filters"));
    expect(navigationBoundary).toContainElement(screen.getByTestId("job-pagination"));
    expect(pendingRegion).toContainElement(screen.getByTestId("job-table"));
    expect(pendingRegion).not.toContainElement(screen.getByTestId("job-pagination"));
  });

  it("renders page 2 with its visible range, filters, and pagination props", async () => {
    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ page: "2" }),
      }),
    );

    const filters = {
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
    };
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 51–100 of 620 public openings for this season. Sorted by Added to IS Jobs (newest first).",
    );
    expect(screen.getByText("620 openings", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "true");
    expect(screen.getByTestId("job-table")).toHaveAttribute("data-job-count", "50");
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-personalize-actions",
      "undefined",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-caption",
      "2026 Job Market openings, sorted by Added to IS Jobs (newest first)",
    );
    const sort = { key: "added", direction: "desc" };
    expect(publicData.listPublicJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      filters,
      sort,
      2,
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute("data-base-path", "/seasons/2026");
    expect(screen.getByTestId("job-pagination")).toHaveAttribute("data-filters", JSON.stringify(filters));
    expect(screen.getByTestId("job-pagination")).toHaveAttribute("data-current-page", "2");
    expect(screen.getByTestId("job-pagination")).toHaveAttribute("data-total-count", "620");
    expect(screen.getByTestId("job-pagination")).toHaveAttribute("data-page-size", "50");
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-sort",
      JSON.stringify(sort),
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-default-sort",
      JSON.stringify(sort),
    );
    expect(screen.getByTestId("job-filters")).toHaveAttribute(
      "data-default-sort",
      JSON.stringify(sort),
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-sort-links",
      JSON.stringify({
        deadline: "/seasons/2026?sort=deadline&direction=asc",
        posted: "/seasons/2026?sort=posted&direction=desc",
        added: "/seasons/2026?sort=added&direction=asc",
      }),
    );
  });

  it("resolves personalized table actions before rendering the season table", async () => {
    const currentUser: PublicUser = {
      id: "user_1",
      name: "Maya Rao",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    };
    vi.mocked(getCurrentUser).mockResolvedValue(currentUser);
    vi.mocked(listTrackedPublicApplicationsForUser).mockResolvedValue([
      { jobId: "job_1", applicationId: "application_1" },
    ]);
    vi.mocked(listPublicJobEditAccessForUser).mockResolvedValue([
      { jobId: "job_2", mode: "submission" },
    ]);

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({}),
      }),
    );

    const visibleJobIds = jobs.slice(0, 50).map((job) => job.id);
    expect(listTrackedPublicApplicationsForUser).toHaveBeenCalledWith(
      currentUser.id,
      visibleJobIds,
    );
    expect(listPublicJobEditAccessForUser).toHaveBeenCalledWith(
      currentUser.id,
      visibleJobIds,
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-current-user-id",
      currentUser.id,
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-tracked-applications",
      JSON.stringify([{ jobId: "job_1", applicationId: "application_1" }]),
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-edit-access",
      JSON.stringify([{ jobId: "job_2", mode: "submission" }]),
    );
  });

  it("renders a filtered result summary", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({
      jobs: jobs.slice(0, 50),
      totalCount: 124,
    });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ tenureTrack: "tenure_track" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 1–50 of 124 openings matching your filters. Sorted by Added to IS Jobs (newest first).",
    );
    expect(publicData.listPublicJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: ["tenure_track"] },
      { key: "added", direction: "desc" },
      1,
    );
  });

  it("hides past deadlines by default when sorting by deadline", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({
      jobs: jobs.slice(0, 50),
      totalCount: 124,
    });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ sort: "deadline" }),
      }),
    );

    const filters = { q: "", types: [], regions: [], tenureTracks: [] };
    const sort = { key: "deadline", direction: "asc" };
    expect(publicData.listPublicJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      { ...filters, excludePastDeadlines: true },
      sort,
      1,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 1–50 of 124 openings matching your filters. Sorted by Deadline (soonest first).",
    );
    expect(screen.getByTestId("job-filters")).toHaveAttribute(
      "data-show-past-deadlines",
      "undefined",
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-filters",
      JSON.stringify(filters),
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-sort-links",
      JSON.stringify({
        deadline: "/seasons/2026?sort=deadline&direction=desc",
        posted: "/seasons/2026?sort=posted&direction=desc",
        added: "/seasons/2026",
      }),
    );
  });

  it("offers to show past deadlines when the default deadline filter has no results", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({
      jobs: [],
      totalCount: 0,
    });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ sort: "deadline", direction: "asc" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "No openings match your filters. Sorted by Deadline (soonest first).",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-title",
      "No openings match your filters.",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-action-label",
      "Show past deadlines",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-action-href",
      "/seasons/2026?sort=deadline&direction=asc&showPastDeadlines=true",
    );
  });

  it("shows past deadlines on opt-out and preserves that state only for deadline views", async () => {
    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({
          page: "2",
          sort: "deadline",
          showPastDeadlines: "true",
        }),
      }),
    );

    const filters = {
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
      showPastDeadlines: true,
    };
    const sort = { key: "deadline", direction: "asc" };
    expect(publicData.listPublicJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: [] },
      sort,
      2,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 51–100 of 620 public openings for this season. Sorted by Deadline (soonest first).",
    );
    expect(screen.getByTestId("job-filters")).toHaveAttribute(
      "data-show-past-deadlines",
      "true",
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-filters",
      JSON.stringify(filters),
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-sort-links",
      JSON.stringify({
        deadline: "/seasons/2026?sort=deadline&direction=desc&showPastDeadlines=true",
        posted: "/seasons/2026?sort=posted&direction=desc",
        added: "/seasons/2026",
      }),
    );
  });

  it("renders an unfiltered zero-result summary on page 1", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({ jobs: [], totalCount: 0 });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ page: "1" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "No public openings for this season. Sorted by Added to IS Jobs (newest first).",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute("data-job-count", "0");
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-title",
      "No public openings for this season.",
    );
  });

  it("renders a filtered zero-result summary with a clear action", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({ jobs: [], totalCount: 0 });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ region: "Europe" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "No openings match your filters. Sorted by Added to IS Jobs (newest first).",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-title",
      "No openings match your filters.",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-action-href",
      "/seasons/2026",
    );
  });

  it("normalizes a nondefault sort and drops stale deadline visibility state", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({
      jobs: [],
      totalCount: 0,
    });

    render(
      await SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({
          region: "Europe",
          sort: "posted",
          direction: "asc",
          showPastDeadlines: "true",
        }),
      }),
    );

    const filters = { q: "", types: [], regions: ["Europe"], tenureTracks: [] };
    const sort = { key: "posted", direction: "asc" };
    expect(publicData.listPublicJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      filters,
      sort,
      1,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "No openings match your filters. Sorted by Job posted (oldest first).",
    );
    expect(screen.getByTestId("job-filters")).toHaveAttribute(
      "data-sort",
      JSON.stringify(sort),
    );
    expect(screen.getByTestId("job-filters")).toHaveAttribute(
      "data-show-past-deadlines",
      "undefined",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-empty-action-href",
      "/seasons/2026?sort=posted&direction=asc",
    );
    expect(screen.getByTestId("job-table")).toHaveAttribute(
      "data-sort-links",
      JSON.stringify({
        deadline: "/seasons/2026?region=Europe&sort=deadline&direction=asc",
        posted: "/seasons/2026?region=Europe&sort=posted&direction=desc",
        added: "/seasons/2026?region=Europe",
      }),
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-sort",
      JSON.stringify(sort),
    );
    expect(screen.getByTestId("job-pagination")).toHaveAttribute(
      "data-filters",
      JSON.stringify(filters),
    );
  });

  it("returns not found for an out-of-range page", async () => {
    vi.mocked(publicData.listPublicJobsPageForSeason).mockResolvedValue({ jobs: [], totalCount: 620 });

    await expect(
      SeasonPageContent({
        params: Promise.resolve({ year: "2026" }),
        searchParams: Promise.resolve({ page: "14" }),
      }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("uses the season name in page metadata", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ year: "2026" }) }),
    ).resolves.toMatchObject({
      title: "2026 Job Market",
      description: expect.stringContaining("2026 Job Market"),
    });
  });

  it("returns not found from blocking metadata for an unknown season", async () => {
    vi.mocked(publicData.getPublicSeasonBySlug).mockResolvedValueOnce(undefined);

    await expect(
      generateMetadata({ params: Promise.resolve({ year: "missing" }) }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});

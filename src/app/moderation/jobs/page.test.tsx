import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobRecord, PublicUser } from "@/lib/db/types";
import type { JobSort, JobSortKey } from "@/lib/job-sort";

const mocks = vi.hoisted(() => ({
  getModerationAttentionCounts: vi.fn(),
  requirePageModerator: vi.fn(),
  listModerationJobs: vi.fn(),
  listSeasons: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePageModerator: mocks.requirePageModerator,
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/queries", () => ({
  getModerationAttentionCounts: mocks.getModerationAttentionCounts,
  listModerationJobs: mocks.listModerationJobs,
  listSeasons: mocks.listSeasons,
}));
vi.mock("@/components/moderation-action-form", () => ({
  ModerationActionForm: ({ action }: { action: string }) => <span>{action}</span>,
}));
vi.mock("@/components/job-date-sort-controls", () => ({
  JobDateSortControls: ({
    sort,
    links,
  }: {
    sort: JobSort;
    links: Record<JobSortKey, string>;
  }) => (
    <div
      data-testid="date-sort-controls"
      data-sort={JSON.stringify(sort)}
      data-links={JSON.stringify(links)}
    />
  ),
  JobDateTableHead: ({
    field,
    label,
    href,
  }: {
    field: JobSortKey;
    label: string;
    href?: string;
  }) => (
    <th data-testid={`date-sort-head-${field}`} data-href={href}>
      {label}
    </th>
  ),
}));

import { ModerationJobsContent } from "@/app/moderation/jobs/page";

const moderator: PublicUser = {
  id: "moderator_1",
  name: "Morgan Moderator",
  role: "moderator",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const datedJob: JobRecord & { pendingSuggestionCount: number } = {
  id: "job_dated",
  slug: "dated-job",
  positionName: "Assistant Professor",
  university: "Example University",
  universityId: "university_1",
  schoolDepartment: "Information Systems",
  url: "https://example.edu/jobs/dated",
  applicationUrl: "",
  canonicalUrl: "https://example.edu/jobs/dated",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "2026-08-31",
  deadlineIsPriority: true,
  postedOn: "2026-06-15",
  region: "North America",
  status: "pending",
  source: "user_submission",
  seasonId: "season_2026",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  submittedBy: "user_1",
  submitterAnonymous: false,
  approvedBy: null,
  approvedAt: null,
  createdAt: "2026-07-01T12:00:00.000Z",
  updatedAt: "2026-07-01T12:00:00.000Z",
  pendingSuggestionCount: 2,
};

const undatedJob: JobRecord & { pendingSuggestionCount: number } = {
  ...datedJob,
  id: "job_undated",
  slug: "undated-job",
  positionName: "Open Rank Professor",
  deadline: "",
  deadlineIsPriority: false,
  postedOn: "",
  createdAt: "2026-07-02T12:00:00.000Z",
  pendingSuggestionCount: 0,
};

describe("job moderation page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePageModerator.mockResolvedValue(moderator);
    mocks.getModerationAttentionCounts.mockResolvedValue({
      pendingJobs: 3,
      pendingSuggestions: 4,
    });
    mocks.listModerationJobs.mockResolvedValue([datedJob, undatedJob]);
    mocks.listSeasons.mockResolvedValue([
      {
        id: "season_2026",
        slug: "2026",
        name: "2026-27 Job Market",
        startsOn: "2026-06-01",
        endsOn: "2027-05-31",
        description: "",
        archiveNote: "",
        maintainers: [],
        createdAt: "2026-05-01T00:00:00.000Z",
        updatedAt: "2026-05-01T00:00:00.000Z",
      },
    ]);
  });

  it("uses the private default sort and renders all three job dates", async () => {
    render(await ModerationJobsContent({ searchParams: Promise.resolve({}) }));

    const moderationViews = screen.getByRole("navigation", {
      name: "Job moderation views",
    });
    expect(screen.getByRole("heading", { name: "Job moderation" })).toBeInTheDocument();
    expect(
      moderationViews.querySelector('[aria-current="page"]'),
    ).toHaveTextContent("Jobs");
    const suggestionsTab = within(moderationViews).getByRole("link", {
      name: "AI suggestions, 4 items requiring attention",
    });
    expect(suggestionsTab).toHaveAttribute(
      "href",
      "/moderation/jobs/suggestions",
    );
    expect(
      suggestionsTab.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent("4");
    const jobsTab = within(moderationViews).getByRole("link", {
      name: "Jobs, 3 items requiring attention",
    });
    expect(jobsTab).toHaveAttribute("aria-current", "page");
    expect(jobsTab.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      "3",
    );
    expect(mocks.getModerationAttentionCounts).toHaveBeenCalledWith(moderator);
    const defaultSort = { key: "added", direction: "desc" };
    expect(mocks.listModerationJobs).toHaveBeenCalledWith(moderator, {
      q: "",
      seasonSlug: undefined,
      status: "active",
      suggestions: "any",
      limit: 51,
      offset: 0,
      sort: defaultSort,
    });
    expect(screen.getByTestId("date-sort-controls")).toHaveAttribute(
      "data-sort",
      JSON.stringify(defaultSort),
    );
    expect(screen.getByTestId("date-sort-controls")).toHaveAttribute(
      "data-links",
      JSON.stringify({
        deadline: "/moderation/jobs?sort=deadline&direction=asc",
        posted: "/moderation/jobs?sort=posted&direction=desc",
        added: "/moderation/jobs?sort=added&direction=asc",
      }),
    );
    expect(screen.getByText("Aug 31, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-08-31",
    );
    expect(screen.getByText("Priority")).toBeInTheDocument();
    expect(screen.getByText("Jun 15, 2026")).toBeInTheDocument();
    expect(screen.getByText("Jul 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("Rolling")).toBeInTheDocument();
    expect(screen.getByText("Not provided")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2 pending" })).toHaveAttribute(
      "href",
      "/moderation/jobs/suggestions",
    );
    expect(screen.getByLabelText("No pending AI suggestions")).toBeInTheDocument();
  });

  it("passes normalized URL sorting to the query and pagination", async () => {
    render(
      await ModerationJobsContent({
        searchParams: Promise.resolve({
          page: "2",
          sort: ["posted", "deadline"],
          direction: ["asc", "desc"],
          q: "security",
          season: "2026",
          status: "archived",
          suggestions: "pending",
        }),
      }),
    );

    expect(mocks.listModerationJobs).toHaveBeenCalledWith(moderator, {
      q: "security",
      seasonSlug: "2026",
      status: "archived",
      suggestions: "pending",
      limit: 51,
      offset: 50,
      sort: { key: "posted", direction: "asc" },
    });
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/moderation/jobs?q=security&season=2026&status=archived&suggestions=pending&sort=posted&direction=asc",
    );
    expect(screen.getByTestId("date-sort-controls")).toHaveAttribute(
      "data-links",
      JSON.stringify({
        deadline: "/moderation/jobs?q=security&season=2026&status=archived&suggestions=pending&sort=deadline&direction=asc",
        posted: "/moderation/jobs?q=security&season=2026&status=archived&suggestions=pending&sort=posted&direction=desc",
        added: "/moderation/jobs?q=security&season=2026&status=archived&suggestions=pending",
      }),
    );
  });
});

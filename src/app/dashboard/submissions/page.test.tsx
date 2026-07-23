import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobRecord } from "@/lib/db/types";
import type { JobSort, JobSortKey } from "@/lib/job-sort";

const mocks = vi.hoisted(() => ({
  requirePageUser: vi.fn(),
  listSubmittedJobsForUser: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requirePageUser: mocks.requirePageUser }));
vi.mock("@/lib/db/queries", () => ({
  listSubmittedJobsForUser: mocks.listSubmittedJobsForUser,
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

import SubmissionsPage from "@/app/dashboard/submissions/page";

const datedJob: JobRecord = {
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
};

const undatedJob: JobRecord = {
  ...datedJob,
  id: "job_undated",
  slug: "undated-job",
  positionName: "Open Rank Professor",
  deadline: "",
  deadlineIsPriority: false,
  postedOn: "",
  createdAt: "2026-07-02T12:00:00.000Z",
};

describe("dashboard submissions page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePageUser.mockResolvedValue({ id: "user_1" });
    mocks.listSubmittedJobsForUser.mockResolvedValue([datedJob, undatedJob]);
  });

  it("uses the private default sort and renders all three job dates", async () => {
    render(await SubmissionsPage({ searchParams: Promise.resolve({}) }));

    const defaultSort = { key: "added", direction: "desc" };
    expect(mocks.listSubmittedJobsForUser).toHaveBeenCalledWith("user_1", {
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
        deadline: "/dashboard/submissions?sort=deadline&direction=asc",
        posted: "/dashboard/submissions?sort=posted&direction=desc",
        added: "/dashboard/submissions?sort=added&direction=asc",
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
    expect(screen.getAllByRole("link", { name: "Edit" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Edit" })[0]).toHaveAttribute(
      "href",
      "/dashboard/submissions/job_dated/edit",
    );
  });

  it("passes normalized URL sorting to the query and pagination", async () => {
    render(
      await SubmissionsPage({
        searchParams: Promise.resolve({
          page: "2",
          sort: ["posted", "deadline"],
          direction: ["asc", "desc"],
        }),
      }),
    );

    expect(mocks.listSubmittedJobsForUser).toHaveBeenCalledWith("user_1", {
      limit: 51,
      offset: 50,
      sort: { key: "posted", direction: "asc" },
    });
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/dashboard/submissions?sort=posted&direction=asc",
    );
  });
});

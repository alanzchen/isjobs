import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { JobTable } from "@/components/job-table";
import type { JobRecord, PublicUser } from "@/lib/db/types";

vi.mock("@/app/actions/applications", () => ({
  trackPublicJobFromListingAction: vi.fn(),
}));

const user: PublicUser = {
  id: "user_1",
  name: "Maya Rao",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

const jobs: JobRecord[] = [
  {
    id: "job_1",
    slug: "assistant-professor-information-systems",
    positionName: "Assistant Professor in Information Systems",
    university: "University of Minnesota",
    universityId: "university_1",
    schoolDepartment: "Carlson School of Management",
    url: "https://example.edu/jobs/1",
    applicationUrl: "https://apply.example.edu/jobs/1",
    canonicalUrl: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    postedOn: "2026-06-15",
    region: "North America",
    status: "published",
    source: "seed",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: "submitter_1",
    submitterAnonymous: false,
    submitterName: "Ada Lovelace",
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
  },
  {
    id: "job_2",
    slug: "open-rank-cybersecurity",
    positionName: "Open Rank Faculty Position in Cybersecurity",
    university: "Example University",
    universityId: null,
    schoolDepartment: "",
    url: "https://example.edu/jobs/2",
    applicationUrl: "",
    canonicalUrl: "https://example.edu/jobs/2",
    type: ["Associate Professor", "Professor"],
    tenureTrack: "non_tenure_track",
    deadline: "",
    postedOn: "",
    region: "Europe",
    status: "published",
    source: "seed",
    seasonId: "season_2026",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: null,
    submitterAnonymous: false,
    approvedBy: null,
    approvedAt: null,
    createdAt: "2026-05-02T00:00:00.000Z",
    updatedAt: "2026-05-02T00:00:00.000Z",
  },
];

describe("JobTable", () => {
  it("renders each job once in a single responsive table", () => {
    render(
      <JobTable
        jobs={jobs}
        currentUser={user}
        trackedApplications={[{ jobId: "job_1", applicationId: "application_1" }]}
      />,
    );

    expect(screen.getByRole("table", { name: "Job openings" })).toBeInTheDocument();
    expect(screen.getByTestId("job-list")).toHaveClass("block", "xl:table");
    expect(screen.getByTestId("job-list")).not.toHaveClass("xl:min-w-[1280px]");
    expect(screen.getByRole("columnheader", { name: "Tracker" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Assistant Professor in Information Systems" }),
    ).toHaveLength(1);

    const firstCard = screen.getByTestId("job-row-job_1");
    expect(
      within(firstCard).getByRole("heading", {
        level: 3,
        name: "Assistant Professor in Information Systems",
      }),
    ).toBeInTheDocument();
    expect(within(firstCard).getByRole("link", { name: "Assistant Professor in Information Systems" })).toHaveAttribute(
      "href",
      "/jobs/assistant-professor-information-systems",
    );
    expect(within(firstCard).getByText("University of Minnesota")).toBeInTheDocument();
    expect(within(firstCard).getByText("Carlson School of Management")).toBeInTheDocument();
    expect(firstCard).toHaveTextContent("Contributed by Ada Lovelace");
    expect(within(firstCard).getByText("North America")).toBeInTheDocument();
    expect(within(firstCard).getByText("Tenure Track")).toBeInTheDocument();
    expect(within(firstCard).getByText("Oct 1, 2026")).toBeInTheDocument();
    expect(within(firstCard).getByText("Oct 1, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-10-01",
    );
    expect(within(firstCard).getByText("Jun 15, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-06-15",
    );
    expect(within(firstCard).getByText("May 1, 2026").closest("time")).toHaveAttribute(
      "datetime",
      "2026-05-01T00:00:00.000Z",
    );
    expect(within(firstCard).getByRole("cell", { name: "Region:North America" })).toBeInTheDocument();
    expect(within(firstCard).getByRole("cell", { name: "Track:Tenure Track" })).toBeInTheDocument();
    expect(within(firstCard).getByRole("link", { name: "Added" })).toHaveAttribute(
      "href",
      "/dashboard/tracker/application_1?season=2026",
    );

    const secondCard = screen.getByTestId("job-row-job_2");
    expect(within(secondCard).getByText("Department not specified")).toBeInTheDocument();
    expect(secondCard).not.toHaveTextContent("Contributed by");
    expect(within(secondCard).getByText("Rolling")).toBeInTheDocument();
    expect(within(secondCard).getByText("Not provided")).toBeInTheDocument();
    expect(within(secondCard).getByRole("cell", { name: "Deadline:Rolling" })).toBeInTheDocument();
    const trackButton = within(secondCard).getByRole("button", { name: "Track" });
    expect(trackButton).toBeInTheDocument();
    expect(trackButton.closest("form")).toHaveFormValues({
      jobId: "job_2",
      listingPath: "/",
    });
  });

  it("keeps Track and full date copy clear at compact desktop widths", () => {
    render(<JobTable jobs={jobs} />);

    const table = screen.getByTestId("job-list");
    const columnPercentages = Array.from(table.querySelectorAll("col"), (column) =>
      Number(column.className.match(/w-\[(\d+)%\]/)?.[1]),
    );

    expect(table).not.toHaveClass("xl:min-w-[1280px]");
    expect(Array.from(table.querySelectorAll("col"), (column) => column.className)).toEqual([
      "w-[16%]",
      "w-[18%]",
      "w-[9%]",
      "w-[14%]",
      "w-[12%]",
      "w-[12%]",
      "w-[10%]",
      "w-[9%]",
    ]);
    expect(columnPercentages.reduce((total, width) => total + width, 0)).toBe(100);

    const compactDesktopTableWidth = 1091;
    const horizontalCellPadding = 24;
    const [deadlineWidth, postedWidth] = columnPercentages
      .slice(4, 6)
      .map((width) => (compactDesktopTableWidth * width) / 100 - horizontalCellPadding);
    expect(deadlineWidth).toBeGreaterThan(100);
    expect(postedWidth).toBeGreaterThan(100);
  });

  it("links editable public jobs to the role-appropriate editor", () => {
    render(
      <JobTable
        jobs={jobs}
        currentUser={user}
        editAccess={[
          { jobId: "job_1", mode: "submission" },
          { jobId: "job_2", mode: "moderation" },
        ]}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    expect(
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Edit Assistant Professor in Information Systems",
      }),
    ).toHaveAttribute("href", "/dashboard/submissions/job_1/edit");
    expect(
      within(screen.getByTestId("job-row-job_2")).getByRole("link", {
        name: "Edit Open Rank Faculty Position in Cybersecurity",
      }),
    ).toHaveAttribute("href", "/moderation/jobs/job_2/edit");
    expect(
      Array.from(
        screen.getByTestId("job-list").querySelectorAll("col"),
        (column) => column.className,
      ),
    ).toEqual([
      "w-[15%]",
      "w-[17%]",
      "w-[9%]",
      "w-[14%]",
      "w-[12%]",
      "w-[12%]",
      "w-[10%]",
      "w-[11%]",
    ]);
  });

  it("keeps an edit action visible when tracker actions are hidden", () => {
    render(
      <JobTable
        jobs={jobs}
        showTrackerAction={false}
        editAccess={[{ jobId: "job_1", mode: "submission" }]}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
    expect(
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Edit Assistant Professor in Information Systems",
      }),
    ).toHaveAttribute("href", "/dashboard/submissions/job_1/edit");
    expect(within(screen.getByTestId("job-row-job_1")).queryByRole("button", {
      name: "Track",
    })).not.toBeInTheDocument();
  });

  it("rebalances desktop columns when tracker actions are hidden", () => {
    render(<JobTable jobs={jobs} showTrackerAction={false} />);

    const table = screen.getByTestId("job-list");
    expect(table).not.toHaveClass("xl:min-w-[1280px]");
    expect(Array.from(table.querySelectorAll("col"), (column) => column.className)).toEqual([
      "w-[21%]",
      "w-[24%]",
      "w-[9%]",
      "w-[13%]",
      "w-[11%]",
      "w-[11%]",
      "w-[11%]",
    ]);
    expect(screen.queryByRole("columnheader", { name: "Tracker" })).not.toBeInTheDocument();
  });

  it("exposes responsive date-sort controls and sortable desktop headers", () => {
    const sortLinks = {
      deadline: "/seasons/2026?sort=deadline&direction=desc",
      posted: "/seasons/2026?sort=posted&direction=desc",
      added: "/seasons/2026?sort=added&direction=desc",
    };

    render(
      <JobTable
        jobs={jobs}
        sort={{ key: "deadline", direction: "asc" }}
        sortLinks={sortLinks}
      />,
    );

    const controls = screen.getByRole("navigation", {
      name: "Sort job openings by date",
    });
    expect(controls).toHaveClass("xl:hidden");
    expect(
      within(controls).getByRole("link", {
        name: "Deadline, currently ascending; sort descending",
      }),
    ).toHaveAttribute("href", sortLinks.deadline);

    const table = screen.getByRole("table", { name: "Job openings" });
    expect(within(table).getByRole("columnheader", { name: /Deadline/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(
      within(table).getByRole("link", {
        name: "Sort by Job posted, descending",
      }),
    ).toHaveAttribute("href", sortLinks.posted);
    expect(within(table).getByText("Posted")).toBeInTheDocument();
    expect(within(table).getByText("Added")).toBeInTheDocument();
  });

  it("renders one actionable empty state without responsive table branches", () => {
    render(
      <JobTable
        jobs={[]}
        caption="2026 Job Market openings"
        emptyState={{
          title: "No openings match your filters.",
          guidance: "Try removing one or more filters to broaden your search.",
          action: { label: "Clear all filters", href: "/seasons/2026" },
        }}
      />,
    );

    expect(screen.getAllByText("No openings match your filters.")).toHaveLength(1);
    expect(screen.getByText("Try removing one or more filters to broaden your search.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear all filters" })).toHaveAttribute(
      "href",
      "/seasons/2026",
    );
    expect(screen.queryByTestId("job-list")).not.toBeInTheDocument();
  });

  it("names the unauthenticated tracker link by its action", () => {
    render(<JobTable jobs={jobs} />);

    expect(
      within(screen.getByTestId("job-row-job_1")).getByRole("link", {
        name: "Sign in to track",
      }),
    ).toHaveAttribute(
      "href",
      "/sign-in?returnTo=%2Fjobs%2Fassistant-professor-information-systems",
    );
  });
});

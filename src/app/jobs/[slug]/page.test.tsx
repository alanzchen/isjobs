import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import JobDetailPage, { generateMetadata } from "@/app/jobs/[slug]/page";
import { PersonalizedJobEditButton } from "@/components/job-edit-button";
import {
  JobMoreActions,
  JobTrackerButton,
} from "@/components/job-public-actions";
import { getPublicPublishedJobBySlug } from "@/lib/public-data";
import type { PublicJobDetailRecord } from "@/lib/public-records";

const mocks = vi.hoisted(() => ({
  getApplicationForPublicJob: vi.fn(),
  getCurrentUser: vi.fn(),
  listPublicJobEditAccessForUser: vi.fn(),
  renderJobEditSuggestions: vi.fn(),
}));

vi.mock("@/app/actions/applications", () => ({
  trackPublicJobAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("not found");
  }),
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/components/job-edit-suggestions", () => ({
  PersonalizedJobEditSuggestions: (props: {
    jobId: string;
    jobSlug: string;
  }) => {
    mocks.renderJobEditSuggestions(props);
    return <section aria-label="AI edit suggestions test island" />;
  },
}));

const job: PublicJobDetailRecord = {
  id: "job_1",
  slug: "assistant-professor-information-systems",
  positionName: "Assistant Professor in Information Systems",
  university: "University of Minnesota",
  universityId: "university_1",
  schoolDepartment: "Carlson School of Management",
  url: "https://example.edu/jobs/1",
  applicationUrl: "https://apply.example.edu/jobs/1",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "2026-10-01",
  deadlineIsPriority: false,
  postedOn: "2026-06-20",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  createdAt: "2026-07-01T12:00:00.000Z",
  updatedAt: "2026-07-09T15:30:00.000Z",
  submitterName: "Ada Lovelace",
  editHistory: [
    {
      kind: "published",
      editedAt: "2026-07-01T12:00:00.000Z",
      changes: [],
    },
    {
      kind: "updated",
      editedAt: "2026-07-09T15:30:00.000Z",
      changes: [
        {
          field: "deadline",
          previousValue: "2026-09-15",
          newValue: "2026-10-01",
        },
        {
          field: "postedOn",
          previousValue: "2026-06-10",
          newValue: "2026-06-20",
        },
      ],
    },
  ],
};

vi.mock("@/lib/db/queries", () => ({
  getApplicationForPublicJob: mocks.getApplicationForPublicJob,
  listPublicJobEditAccessForUser: mocks.listPublicJobEditAccessForUser,
}));

vi.mock("@/lib/public-data", () => ({
  getPublicPublishedJobBySlug: vi.fn(async () => job),
  listPublicUniversitySlugsByIds: vi.fn(async () => ({
    university_1: "university-of-minnesota",
  })),
}));

describe("JobDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue(undefined);
    mocks.getApplicationForPublicJob.mockResolvedValue(undefined);
    mocks.listPublicJobEditAccessForUser.mockResolvedValue([]);
  });

  it("shows the original posting date separately from database freshness", async () => {
    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.getAllByText("Job posted")[0].nextElementSibling).toHaveTextContent("Jun 20, 2026");
    const createdAt = screen.getByText("Jul 1, 2026");
    expect(createdAt).toHaveAttribute("datetime", job.createdAt);
    expect(createdAt.parentElement).toHaveTextContent("Added to IS Jobs Jul 1, 2026");
    const updatedAt = screen.getByText("Jul 9, 2026");
    expect(updatedAt).toHaveAttribute("datetime", job.updatedAt);
    expect(updatedAt.parentElement).toHaveTextContent("Updated Jul 9, 2026");
    expect(
      screen.getByRole("link", { name: /Apply for this job \(opens in a new tab\)/i }),
    ).toHaveAttribute("href", job.applicationUrl);
    expect(
      screen.getByRole("link", { name: /Open original post \(opens in a new tab\)/i }),
    ).toHaveAttribute("href", job.url);
    expect(
      screen.getByRole("link", { name: /^Original posting \(opens in a new tab\)$/i }),
    ).toHaveAttribute("href", job.url);
    expect(screen.getByRole("link", { name: "Back to 2026 jobs" })).toHaveAttribute(
      "href",
      "/seasons/2026",
    );
    expect(screen.getByRole("region", { name: "Job actions" })).toBeInTheDocument();
    expect(screen.getByText("Apply on employer site").closest("a")).toHaveAttribute(
      "href",
      job.applicationUrl,
    );
    expect(screen.getByRole("link", { name: /season maintainers/i })).toHaveAttribute(
      "href",
      "/seasons/2026#maintainers",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: job.positionName }).parentElement,
    ).toHaveTextContent("Contributed by Ada Lovelace");
    expect(screen.getByRole("link", { name: job.university })).toHaveAttribute(
      "href",
      "/universities/university-of-minnesota",
    );
    const history = screen.getByRole("region", { name: "Edit history" });
    const publishedEntry = within(history).getByText("Listing published").closest("li");
    const updatedEntry = within(history).getByText("Listing updated").closest("li");
    expect(publishedEntry).toHaveTextContent("Contributed by Ada Lovelace");
    expect(updatedEntry).not.toHaveTextContent("Ada Lovelace");
    expect(within(history).getByText("Sep 15, 2026")).toBeInTheDocument();
    expect(within(history).getByText("Oct 1, 2026")).toBeInTheDocument();
    expect(within(history).getByText("Job posted")).toBeInTheDocument();
    expect(within(history).getByText("Jun 10, 2026")).toBeInTheDocument();
    expect(screen.queryByText("Moderator")).not.toBeInTheDocument();
  });

  it("places the private suggestion island after source details and before public edit history", async () => {
    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    const sourceDetails = screen
      .getByRole("link", {
        name: /^Original posting \(opens in a new tab\)$/i,
      })
      .closest("div");
    const suggestionIsland = screen.getByRole("region", {
      name: "AI edit suggestions test island",
    });
    const history = screen.getByRole("region", { name: "Edit history" });

    expect(sourceDetails).not.toBeNull();
    expect(
      sourceDetails!.compareDocumentPosition(suggestionIsland) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      suggestionIsland.compareDocumentPosition(history) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(mocks.renderJobEditSuggestions).toHaveBeenCalledWith({
      jobId: job.id,
      jobSlug: job.slug,
    });
  });

  it("explains priority deadlines and renders their public edit history", async () => {
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce({
      ...job,
      deadlineIsPriority: true,
      editHistory: [
        ...job.editHistory,
        {
          kind: "updated",
          editedAt: "2026-07-10T15:30:00.000Z",
          changes: [{
            field: "deadlineIsPriority",
            previousValue: false,
            newValue: true,
          }],
        },
      ],
    });

    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.getByText("Priority deadline").nextElementSibling).toHaveTextContent(
      "Oct 1, 2026Priority · applications may stay open",
    );
    const history = screen.getByRole("region", { name: "Edit history" });
    expect(within(history).getByText("Deadline policy")).toBeInTheDocument();
    expect(within(history).getByText("Final deadline")).toBeInTheDocument();
    expect(within(history).getByText("Priority, then rolling")).toBeInTheDocument();
  });

  it("omits contributor credit when the public record has no display name", async () => {
    const uncreditedJob: PublicJobDetailRecord = { ...job };
    delete uncreditedJob.submitterName;
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce(uncreditedJob);

    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.queryByText(/Contributed by/)).not.toBeInTheDocument();
  });

  it("uses general navigation and omits season contacts for an unassigned job", async () => {
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce({
      ...job,
      seasonSlug: "",
      seasonName: "Unassigned season",
    });

    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.getByRole("link", { name: "Back to jobs" })).toHaveAttribute("href", "/jobs");
    expect(screen.queryByRole("link", { name: /season maintainers/i })).not.toBeInTheDocument();
  });

  it("omits the application action when no direct application URL is available", async () => {
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce({ ...job, applicationUrl: "" });

    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.queryByRole("link", { name: /Apply for this job/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open original post \(opens in a new tab\)/i }),
    ).toHaveAttribute("href", job.url);
  });

  it("labels an unknown original posting date without calling it rolling", async () => {
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce({ ...job, postedOn: "" });

    render(
      await JobDetailPage({
        params: Promise.resolve({ slug: job.slug }),
      }),
    );

    expect(screen.getAllByText("Job posted")[0].nextElementSibling).toHaveTextContent("Not provided");
  });

  it.each([
    ["submission", "/dashboard/submissions/job_1/edit"],
    ["moderation", "/moderation/jobs/job_1/edit"],
  ] as const)("shows the %s edit action to an authorized user", async (mode, href) => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Maya Rao",
      role: mode === "moderation" ? "moderator" : "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    mocks.listPublicJobEditAccessForUser.mockResolvedValue([{ jobId: job.id, mode }]);

    render(await PersonalizedJobEditButton({ jobId: job.id }));

    expect(screen.getByRole("link", { name: "Edit listing" })).toHaveAttribute("href", href);
    expect(mocks.listPublicJobEditAccessForUser).toHaveBeenCalledWith("user_1", [job.id]);
  });

  it("does not show Edit to a signed-in user without access", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Maya Rao",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });

    render(await PersonalizedJobEditButton({ jobId: job.id }));

    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("provides listing-specific metadata", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ slug: job.slug }) }),
    ).resolves.toMatchObject({
      title: "Assistant Professor in Information Systems",
      description: expect.stringContaining("University of Minnesota"),
    });
  });

  it("opens an existing tracker entry in the public job's season", () => {
    render(
      <JobTrackerButton
        jobId="job_1"
        jobSlug={job.slug}
        seasonSlug="2026"
        trackedApplicationId="application_1"
        signedIn
      />,
    );

    expect(screen.getByRole("link", { name: /Open tracker/i })).toHaveAttribute(
      "href",
      "/dashboard/tracker/application_1?season=2026",
    );
  });

  it("presents a touch-friendly save action for a signed-in untracked job", () => {
    render(
      <JobTrackerButton
        jobId="job_1"
        jobSlug={job.slug}
        seasonSlug="2026"
        signedIn
      />,
    );

    const saveButton = screen.getByRole("button", { name: "Save to tracker" });
    expect(saveButton).toHaveClass("min-h-11");
    expect(saveButton.closest("form")).toHaveFormValues({ jobId: "job_1" });
  });

  it("groups original-posting and authorized edit links under mobile more actions", () => {
    render(
      <JobMoreActions
        originalUrl={job.url}
        editHref="/dashboard/submissions/job_1/edit"
      />,
    );

    const summary = screen.getByText("More actions", { selector: "summary" });
    expect(summary).toHaveClass("min-h-11");
    const details = summary.closest("details");
    expect(details).not.toBeNull();
    expect(
      within(details!).getByRole("link", {
        name: "View original posting (opens in a new tab)",
        hidden: true,
      }),
    ).toHaveAttribute("href", job.url);
    expect(
      within(details!).getByRole("link", { name: "Edit listing", hidden: true }),
    ).toHaveAttribute("href", "/dashboard/submissions/job_1/edit");
  });

  it("returns not found from blocking metadata for an unknown job", async () => {
    vi.mocked(getPublicPublishedJobBySlug).mockResolvedValueOnce(undefined);

    await expect(
      generateMetadata({ params: Promise.resolve({ slug: "missing" }) }),
    ).rejects.toThrow("not found");
  });
});

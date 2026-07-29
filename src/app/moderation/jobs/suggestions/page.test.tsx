import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicUser } from "@/lib/db/types";
import type { ReviewableJobEditSuggestion } from "@/lib/job-suggestions";

const mocks = vi.hoisted(() => ({
  getModerationAttentionCounts: vi.fn(),
  listPendingJobEditSuggestionQueueForModerator: vi.fn(),
  requirePageModerator: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requirePageModerator: mocks.requirePageModerator,
}));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));
vi.mock("@/lib/db/queries", () => ({
  getModerationAttentionCounts: mocks.getModerationAttentionCounts,
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  listPendingJobEditSuggestionQueueForModerator:
    mocks.listPendingJobEditSuggestionQueueForModerator,
}));
vi.mock("@/components/job-edit-suggestions-panel", () => ({
  JobEditSuggestionsPanel: ({
    description,
    editHref,
    heading,
    initialSuggestions,
    sectionId,
    variant,
  }: {
    description: string;
    editHref: string;
    heading: string;
    initialSuggestions: ReviewableJobEditSuggestion[];
    sectionId: string;
    variant: string;
  }) => (
    <section
      role="region"
      aria-label={heading}
      data-description={description}
      data-edit-href={editHref}
      data-section-id={sectionId}
      data-suggestion-ids={initialSuggestions.map((suggestion) => suggestion.id).join(",")}
      data-variant={variant}
    />
  ),
}));

import {
  ModerationJobSuggestionsContent,
} from "@/app/moderation/jobs/suggestions/page";

const moderator: PublicUser = {
  id: "moderator_1",
  name: "Morgan Moderator",
  role: "moderator",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("AI suggestion moderation page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePageModerator.mockResolvedValue(moderator);
    mocks.getModerationAttentionCounts.mockResolvedValue({
      pendingJobs: 2,
      pendingSuggestions: 3,
    });
    mocks.listPendingJobEditSuggestionQueueForModerator.mockResolvedValue([]);
  });

  it("groups the authorized queue by job and exposes inline review panels", async () => {
    mocks.listPendingJobEditSuggestionQueueForModerator.mockResolvedValue([
      queueItem("suggestion_1"),
      queueItem("suggestion_2"),
      queueItem("suggestion_3", {
        id: "job_2",
        slug: "associate-professor",
        positionName: "Associate Professor",
        university: "Second University",
        seasonSlug: "2027",
      }),
    ]);

    render(
      await ModerationJobSuggestionsContent({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(mocks.requirePageModerator).toHaveBeenCalledWith(
      "/moderation/jobs/suggestions",
    );
    expect(
      mocks.listPendingJobEditSuggestionQueueForModerator,
    ).toHaveBeenCalledWith(moderator, { limit: 26, offset: 0 });

    const views = screen.getByRole("navigation", {
      name: "Job moderation views",
    });
    const jobsTab = within(views).getByRole("link", {
      name: "Jobs, 2 items requiring attention",
    });
    expect(jobsTab).toHaveAttribute("href", "/moderation/jobs");
    expect(jobsTab.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      "2",
    );
    const suggestionsTab = within(views).getByRole("link", {
      name: "AI suggestions, 3 items requiring attention",
    });
    expect(suggestionsTab).toHaveAttribute("aria-current", "page");
    expect(
      suggestionsTab.querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent("3");
    expect(mocks.getModerationAttentionCounts).toHaveBeenCalledWith(moderator);

    const firstJob = screen.getByRole("region", {
      name: "AI suggestions for Assistant Professor",
    });
    expect(firstJob).toHaveAttribute(
      "data-suggestion-ids",
      "suggestion_1,suggestion_2",
    );
    expect(firstJob).toHaveAttribute(
      "data-edit-href",
      "/moderation/jobs/job_1/edit",
    );
    expect(firstJob).toHaveAttribute(
      "data-description",
      "Example University · 2026 season",
    );
    expect(firstJob).toHaveAttribute("data-variant", "card");
    expect(
      screen.getByRole("region", {
        name: "AI suggestions for Associate Professor",
      }),
    ).toBeInTheDocument();
  });

  it("paginates the cross-job suggestion queue", async () => {
    mocks.listPendingJobEditSuggestionQueueForModerator.mockResolvedValue([
      queueItem("suggestion_26"),
    ]);

    render(
      await ModerationJobSuggestionsContent({
        searchParams: Promise.resolve({ page: "2" }),
      }),
    );

    expect(
      mocks.listPendingJobEditSuggestionQueueForModerator,
    ).toHaveBeenCalledWith(moderator, { limit: 26, offset: 25 });
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/moderation/jobs/suggestions",
    );
    expect(screen.getByText("Page 2")).toBeInTheDocument();
  });

  it("shows a clear empty state when no suggestions are pending", async () => {
    render(
      await ModerationJobSuggestionsContent({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "No pending AI suggestions" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});

function queueItem(
  suggestionId: string,
  job: {
    id: string;
    slug: string;
    positionName: string;
    university: string;
    seasonSlug: string;
  } = {
    id: "job_1",
    slug: "assistant-professor",
    positionName: "Assistant Professor",
    university: "Example University",
    seasonSlug: "2026",
  },
) {
  const suggestion: ReviewableJobEditSuggestion = {
    id: suggestionId,
    jobId: job.id,
    jobSlug: job.slug,
    sourceKind: "personal_token",
    sourceLabel: "Metadata agent",
    submittedAt: "2026-07-28T10:00:00.000Z",
    rationale: "The official posting uses an updated title.",
    evidence: [
      {
        url: "https://example.edu/jobs/source",
        title: "Official posting",
        quote: "Updated title",
      },
    ],
    fields: [
      {
        field: "positionName",
        label: "Position",
        baseValue: "Old title",
        currentValue: "Old title",
        proposedValue: job.positionName,
        state: "ready",
        derived: false,
      },
    ],
  };
  return { job, suggestion };
}

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PersonalizedJobEditSuggestions } from "@/components/job-edit-suggestions";
import type { ReviewableJobEditSuggestion } from "@/lib/job-suggestions";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  listPendingJobEditSuggestionsForModerator: vi.fn(),
  renderPanel: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/lib/services/job-suggestions", () => ({
  listPendingJobEditSuggestionsForModerator:
    mocks.listPendingJobEditSuggestionsForModerator,
}));

vi.mock("@/components/job-edit-suggestions-panel", () => ({
  JobEditSuggestionsPanel: (props: {
    editHref: string;
    initialSuggestions: ReviewableJobEditSuggestion[];
    jobId: string;
    jobSlug: string;
  }) => {
    mocks.renderPanel(props);
    return <section aria-label="Rendered suggestion panel" />;
  },
}));

const moderator = {
  id: "moderator_1",
  name: "Maya Rao",
  role: "moderator",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

const suggestion: ReviewableJobEditSuggestion = {
  id: "43e326da-f45d-4f59-8c2a-529938bd302f",
  jobId: "job_1",
  jobSlug: "assistant-professor-information-systems",
  sourceKind: "personal_token",
  sourceLabel: "Metadata review bot",
  submittedAt: "2026-07-28T14:30:00.000Z",
  rationale: "The official posting contains a newer date.",
  evidence: [
    {
      url: "https://jobs.example.edu/123",
      title: "Official posting",
      quote: "",
    },
  ],
  fields: [
    {
      field: "postedOn",
      label: "Job posted",
      baseValue: "2026-07-18",
      currentValue: "2026-07-18",
      proposedValue: "2026-07-21",
      state: "ready",
      derived: false,
    },
  ],
};

describe("PersonalizedJobEditSuggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue(undefined);
    mocks.listPendingJobEditSuggestionsForModerator.mockResolvedValue([]);
  });

  it("does not query private moderation data for a signed-out visitor", async () => {
    expect(
      await PersonalizedJobEditSuggestions({
        jobId: "job_1",
        jobSlug: suggestion.jobSlug,
      }),
    ).toBeNull();
    expect(
      mocks.listPendingJobEditSuggestionsForModerator,
    ).not.toHaveBeenCalled();
  });

  it("renders nothing when an authorized viewer has no pending suggestions", async () => {
    mocks.getCurrentUser.mockResolvedValue(moderator);

    expect(
      await PersonalizedJobEditSuggestions({
        jobId: "job_1",
        jobSlug: suggestion.jobSlug,
      }),
    ).toBeNull();
    expect(
      mocks.listPendingJobEditSuggestionsForModerator,
    ).toHaveBeenCalledWith(moderator, "job_1");
  });

  it("passes private suggestions into the moderator-only client panel", async () => {
    mocks.getCurrentUser.mockResolvedValue(moderator);
    mocks.listPendingJobEditSuggestionsForModerator.mockResolvedValue([
      suggestion,
    ]);

    render(
      await PersonalizedJobEditSuggestions({
        jobId: "job_1",
        jobSlug: suggestion.jobSlug,
      }),
    );

    expect(
      screen.getByRole("region", { name: "Rendered suggestion panel" }),
    ).toBeInTheDocument();
    expect(mocks.renderPanel).toHaveBeenCalledWith({
      jobId: "job_1",
      jobSlug: suggestion.jobSlug,
      editHref: "/moderation/jobs/job_1/edit",
      initialSuggestions: [suggestion],
    });
  });
});

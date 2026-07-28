import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JobEditSuggestionsPanel } from "@/components/job-edit-suggestions-panel";
import type {
  JobSuggestionReviewActionState,
  ReviewableJobEditSuggestion,
} from "@/lib/job-suggestions";

const navigation = vi.hoisted(() => {
  const refresh = vi.fn();
  return { refresh, router: { refresh } };
});

vi.mock("next/navigation", () => ({
  useRouter: () => navigation.router,
}));

vi.mock("@/app/actions/job-suggestions", () => ({
  reviewJobEditSuggestionAction: vi.fn(),
}));

const suggestion: ReviewableJobEditSuggestion = {
  id: "7d877614-1ff3-4a41-a3f1-c292f0556872",
  jobId: "job_1",
  jobSlug: "assistant-professor-information-systems",
  sourceKind: "oauth_access",
  sourceLabel: "Academic Jobs Metadata Agent",
  submittedAt: "2026-07-28T14:30:00.000Z",
  rationale:
    "The employer posting lists a later posting date and describes this role as tenure track.",
  evidence: [
    {
      url: "https://careers.example.edu/jobs/123",
      title: "Official employer posting",
      quote: "Posted July 21, 2026. This is a tenure-track appointment.",
    },
  ],
  confidence: 0.92,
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
    {
      field: "tenureTrack",
      label: "Track",
      baseValue: "non_tenure_track",
      currentValue: "non_tenure_track",
      proposedValue: "tenure_track",
      state: "ready",
      derived: false,
    },
    {
      field: "type",
      label: "Type",
      baseValue: ["Assistant Professor"],
      currentValue: ["Assistant Professor", "Open Rank"],
      proposedValue: ["Assistant Professor", "Open Rank"],
      state: "already_current",
      derived: false,
    },
    {
      field: "deadline",
      label: "Deadline",
      baseValue: "2026-09-01",
      currentValue: "2026-09-15",
      proposedValue: "2026-10-01",
      state: "conflict",
      derived: false,
      dependencyGroup: "deadline",
    },
  ],
};

const groupedSuggestion: ReviewableJobEditSuggestion = {
  ...suggestion,
  id: "55c77de1-7416-403e-a54f-e3f7b40173a3",
  confidence: undefined,
  fields: [
    {
      field: "deadline",
      label: "Deadline",
      baseValue: "2026-09-01",
      currentValue: "2026-09-01",
      proposedValue: "2026-10-01",
      state: "ready",
      derived: false,
      dependencyGroup: "deadline",
    },
    {
      field: "deadlineIsPriority",
      label: "Deadline policy",
      baseValue: false,
      currentValue: false,
      proposedValue: true,
      state: "ready",
      derived: false,
      dependencyGroup: "deadline",
    },
  ],
};

function renderPanel(
  initialSuggestions: ReviewableJobEditSuggestion[] = [suggestion],
  reviewAction?: (
    previousState: JobSuggestionReviewActionState,
    formData: FormData,
  ) => Promise<JobSuggestionReviewActionState>,
) {
  return render(
    <JobEditSuggestionsPanel
      jobId="job_1"
      jobSlug={suggestion.jobSlug}
      editHref="/moderation/jobs/job_1/edit"
      initialSuggestions={initialSuggestions}
      reviewAction={reviewAction}
    />,
  );
}

describe("JobEditSuggestionsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders provenance, evidence, field diffs, and conflict-safe defaults", () => {
    renderPanel();

    expect(
      screen.getByRole("region", { name: "AI edit suggestions" }),
    ).toHaveAttribute("data-job-id", "job_1");
    expect(screen.getByText("1 pending")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Academic Jobs Metadata Agent",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("OAuth application")).toBeInTheDocument();
    expect(screen.getByText("Agent confidence: 92%")).toBeInTheDocument();
    expect(screen.getByText("Needs review")).toBeInTheDocument();

    expect(screen.getByRole("checkbox", { name: "Job posted" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Track" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Type" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Deadline" })).toBeDisabled();
    expect(screen.getByText("Already current")).toBeInTheDocument();
    expect(screen.getByText("Job changed since suggestion")).toBeInTheDocument();
    expect(screen.getByText("Base when suggested: Sep 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("Jul 18, 2026")).toBeInTheDocument();
    expect(screen.getByText("Jul 21, 2026")).toBeInTheDocument();

    const evidence = screen.getByText("Review evidence (1)", {
      selector: "summary",
    });
    expect(evidence).toHaveClass("min-h-11");
    const sourceLink = screen.getByRole("link", {
      name: "Official employer posting (opens in a new tab)",
    });
    expect(sourceLink).toHaveAttribute(
      "href",
      "https://careers.example.edu/jobs/123",
    );
    expect(sourceLink).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getByText(suggestion.rationale)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Open full edit form" })[0],
    ).toHaveAttribute("href", "/moderation/jobs/job_1/edit");
  });

  it("supports a uniquely labelled card presentation in the aggregate queue", () => {
    render(
      <JobEditSuggestionsPanel
        jobId="job_1"
        jobSlug={suggestion.jobSlug}
        editHref="/moderation/jobs/job_1/edit"
        initialSuggestions={[suggestion]}
        heading="AI suggestions for Assistant Professor"
        description="Example University · 2026 season"
        sectionId="ai-edit-suggestions-assistant-professor"
        variant="card"
      />,
    );

    const region = screen.getByRole("region", {
      name: "AI suggestions for Assistant Professor",
    });
    expect(region).toHaveAttribute(
      "id",
      "ai-edit-suggestions-assistant-professor",
    );
    expect(region).toHaveClass("rounded-md", "border", "bg-card");
    expect(screen.getByText("Example University · 2026 season")).toBeInTheDocument();
  });

  it("toggles every ready field in a dependency group together", () => {
    renderPanel([groupedSuggestion]);

    const deadline = screen.getByRole("checkbox", { name: "Deadline" });
    const deadlinePolicy = screen.getByRole("checkbox", {
      name: "Deadline policy",
    });
    expect(deadline).toBeChecked();
    expect(deadlinePolicy).toBeChecked();

    fireEvent.click(deadline);
    expect(deadline).not.toBeChecked();
    expect(deadlinePolicy).not.toBeChecked();
    expect(screen.getByText("0 of 2 ready fields selected.")).toBeInTheDocument();

    fireEvent.click(deadlinePolicy);
    expect(deadline).toBeChecked();
    expect(deadlinePolicy).toBeChecked();
    expect(screen.getByText("All 2 ready fields are selected.")).toBeInTheDocument();
  });

  it("distinguishes a direct conflict from a field blocked only by its dependency group", () => {
    const conflictedGroup: ReviewableJobEditSuggestion = {
      ...groupedSuggestion,
      fields: [
        {
          ...groupedSuggestion.fields[0],
          currentValue: "2026-09-15",
          state: "conflict",
        },
        {
          ...groupedSuggestion.fields[1],
          state: "conflict",
        },
      ],
    };

    renderPanel([conflictedGroup]);

    expect(screen.getByText("Job changed since suggestion")).toBeInTheDocument();
    expect(screen.getByText("Grouped with deadline")).toBeInTheDocument();
    expect(screen.getAllByText(/Base when suggested:/)).toHaveLength(1);
  });

  it("summarizes selected fields in a confirmation dialog and restores focus on cancel", async () => {
    renderPanel([groupedSuggestion]);

    const trigger = screen.getByRole("button", { name: "Apply selected (2)" });
    expect(trigger).toHaveClass("min-h-11", "order-2");
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", {
      name: "Apply 2 suggested changes?",
    });
    expect(
      within(dialog).getByText(
        "The public job listing will update immediately. The changes will appear in edit history.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Deadline")).toBeInTheDocument();
    expect(within(dialog).getByText("Deadline policy")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Apply changes" })).toHaveClass(
      "min-h-11",
    );
    expect(
      within(dialog).getByRole("button", { name: "Apply changes" }).closest("form"),
    ).toHaveFormValues({
      suggestionId: groupedSuggestion.id,
      decision: "accept",
      fields: ["deadline", "deadlineIsPriority"],
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("explains that unselected ready fields will not be applied", () => {
    const partialSuggestion: ReviewableJobEditSuggestion = {
      ...groupedSuggestion,
      fields: [...groupedSuggestion.fields, suggestion.fields[0]],
    };
    renderPanel([partialSuggestion]);

    fireEvent.click(screen.getByRole("checkbox", { name: "Job posted" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply selected (2)" }));

    expect(
      screen.getByText(/Unselected ready fields will be recorded as not applied/),
    ).toBeInTheDocument();
  });

  it("collects a required decline reason and an optional private note", async () => {
    renderPanel();

    const trigger = screen.getByRole("button", { name: "Decline" });
    expect(trigger).toHaveClass("min-h-11", "order-3");
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", {
      name: "Decline this suggestion?",
    });
    const reason = within(dialog).getByRole("combobox", { name: "Reason" });
    const note = within(dialog).getByRole("textbox", { name: /Private note/ });
    expect(reason).toBeRequired();
    expect(note).toHaveAttribute("maxlength", "1000");
    fireEvent.change(reason, { target: { value: "outdated" } });
    fireEvent.change(note, { target: { value: "Employer page was updated." } });
    expect(
      within(dialog).getByRole("button", { name: "Decline suggestion" }).closest(
        "form",
      ),
    ).toHaveFormValues({
      suggestionId: suggestion.id,
      decision: "decline",
      reason: "outdated",
      note: "Employer page was updated.",
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("shows live success feedback, updates the pending count, and refreshes the route", async () => {
    const reviewAction = vi.fn(
      async (
        _previousState: JobSuggestionReviewActionState,
        formData: FormData,
      ): Promise<JobSuggestionReviewActionState> => ({
        status: "success",
        message: "The selected fields were applied.",
        suggestionId: String(formData.get("suggestionId")),
        resolution: "accepted",
        appliedFields: formData.getAll("fields") as Array<
          "postedOn" | "tenureTrack"
        >,
        declinedFields: [],
      }),
    );
    renderPanel([suggestion], reviewAction);

    fireEvent.click(screen.getByRole("button", { name: "Apply selected (2)" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Apply changes",
      }),
    );

    const heading = await screen.findByRole("heading", {
      name: "Applied 2 fields",
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "The selected fields were applied.",
    );
    expect(await screen.findByText("0 pending")).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalledOnce();
    expect(heading).toHaveFocus();
    const submitted = reviewAction.mock.calls[0][1];
    expect(submitted.get("suggestionId")).toBe(suggestion.id);
    expect(submitted.getAll("fields")).toEqual(["postedOn", "tenureTrack"]);
  });

  it("keeps the refreshed pending count accurate after a resolved card disappears", async () => {
    const remainingSuggestion: ReviewableJobEditSuggestion = {
      ...suggestion,
      id: "7d877614-1ff3-4a41-a3f1-c292f0556873",
      sourceLabel: "Second metadata agent",
      fields: [suggestion.fields[0]],
    };
    const reviewAction = vi.fn(
      async (
        _previousState: JobSuggestionReviewActionState,
        formData: FormData,
      ): Promise<JobSuggestionReviewActionState> => ({
        status: "success",
        message: "The selected fields were applied.",
        suggestionId: String(formData.get("suggestionId")),
        resolution: "accepted",
        appliedFields: formData.getAll("fields") as Array<
          "postedOn" | "tenureTrack"
        >,
        declinedFields: [],
      }),
    );
    const { rerender } = renderPanel(
      [suggestion, remainingSuggestion],
      reviewAction,
    );

    fireEvent.click(screen.getByRole("button", { name: "Apply selected (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply changes" }));
    expect(await screen.findByText("1 pending")).toBeInTheDocument();

    rerender(
      <JobEditSuggestionsPanel
        jobId="job_1"
        jobSlug={suggestion.jobSlug}
        editHref="/moderation/jobs/job_1/edit"
        initialSuggestions={[remainingSuggestion]}
        reviewAction={reviewAction}
      />,
    );

    expect(screen.getByText("1 pending")).toBeInTheDocument();
  });

  it("keeps a conflicted suggestion visible and refreshes current values", async () => {
    const lowRiskSuggestion: ReviewableJobEditSuggestion = {
      ...suggestion,
      fields: [suggestion.fields[0]],
    };
    const reviewAction = vi.fn(
      async (): Promise<JobSuggestionReviewActionState> => ({
        status: "error",
        code: "conflict",
        message: "The job changed while this suggestion was being reviewed.",
        suggestionId: suggestion.id,
      }),
    );
    renderPanel([lowRiskSuggestion], reviewAction);

    fireEvent.click(screen.getByRole("button", { name: "Apply selected (1)" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "The job changed while this suggestion was being reviewed.",
    );
    expect(alert).toHaveFocus();
    expect(screen.getByText("1 pending")).toBeInTheDocument();
    expect(navigation.refresh).toHaveBeenCalledOnce();
  });
});

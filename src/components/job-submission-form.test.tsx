import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobSubmissionForm } from "@/components/job-submission-form";
import type { JobSubmissionActionState } from "@/lib/job-submission-state";

const errorState: JobSubmissionActionState = {
  status: "error",
  message: "Check the highlighted fields and try again.",
  fieldErrors: {
    positionName: "Position name is required",
    type: "Select at least one job type",
  },
  values: {
    positionName: "A",
    university: "Example University",
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/1",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    region: "North America",
    submitterAnonymous: true,
    keepPrivate: false,
  },
};

describe("JobSubmissionForm", () => {
  it("shows immediate public mode and sign-in-gated private tracking to guests", () => {
    render(<JobSubmissionForm publicSubmission signedIn={false} />);

    expect(screen.getByDisplayValue("public_immediate")).toHaveAttribute(
      "name",
      "submissionMode",
    );
    expect(screen.getByLabelText(/Keep private/)).toBeDisabled();
    expect(screen.queryByLabelText(/Submit anonymously/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Sign in to receive public credit/i }),
    ).toHaveAttribute("href", "/sign-in?returnTo=%2Fjobs%2Fnew");
    expect(screen.getByText(/add this contribution to your submission history/i)).toBeInTheDocument();
    expect(screen.queryByText(/for moderation/i)).not.toBeInTheDocument();
  });

  it("enables recognition, anonymity, and private tracking for signed-in public users", () => {
    render(<JobSubmissionForm publicSubmission signedIn />);

    expect(screen.getByLabelText(/Keep private/)).toBeEnabled();
    expect(screen.getByLabelText(/Submit anonymously/)).toBeInTheDocument();
    expect(screen.getByText("Public submissions appear immediately.")).toBeInTheDocument();
  });

  it("renders recoverable field errors and preserves safe values", () => {
    render(<JobSubmissionForm initialState={errorState} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Check the highlighted fields");
    expect(screen.getByLabelText(/Position name/)).toHaveValue("A");
    expect(screen.getByLabelText(/Position name/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("group", { name: "Type" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Assistant Professor")).toBeChecked();
    expect(screen.getByLabelText(/Submit anonymously/)).toBeChecked();
  });

  it("aligns basic browser constraints with the server schema", () => {
    render(<JobSubmissionForm />);

    expect(screen.getByLabelText(/Position name/)).toHaveAttribute("minlength", "3");
    expect(screen.getByLabelText(/University/)).toHaveAttribute("minlength", "2");
    expect(screen.getByLabelText(/Posting URL/)).toHaveAttribute("maxlength", "2048");
  });
});

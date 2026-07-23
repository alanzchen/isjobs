import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ModerationJobEditForm } from "@/components/moderation-job-edit-form";
import type { JobRecord } from "@/lib/db/types";

const job: JobRecord = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  slug: "assistant-professor-example-university",
  positionName: "Assistant Professor",
  university: "Example University",
  universityId: null,
  schoolDepartment: "Information Systems",
  url: "https://example.edu/jobs/1",
  applicationUrl: "https://apply.example.edu/jobs/1",
  canonicalUrl: "https://example.edu/jobs/1",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "2026-10-01",
  deadlineIsPriority: false,
  postedOn: "2026-07-15",
  region: "North America",
  status: "published",
  source: "user_submission",
  seasonId: "550e8400-e29b-41d4-a716-446655440003",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  submittedBy: null,
  submitterAnonymous: true,
  approvedBy: null,
  approvedAt: null,
  createdAt: "2026-07-15T00:00:00.000Z",
  updatedAt: "2026-07-15T00:00:00.000Z",
};

describe("ModerationJobEditForm", () => {
  it("checks the equality control only when a nonempty application URL matches", () => {
    render(
      <ModerationJobEditForm
        job={{ ...job, applicationUrl: job.url }}
        seasons={[]}
        universities={[]}
      />,
    );

    expect(
      screen.getByRole("checkbox", {
        name: "Application URL is the same as the original post URL",
      }),
    ).toBeChecked();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveValue(
      job.url,
    );
  });

  it("preserves a distinct application URL for editing", () => {
    render(<ModerationJobEditForm job={job} seasons={[]} universities={[]} />);

    expect(
      screen.getByRole("checkbox", {
        name: "Application URL is the same as the original post URL",
      }),
    ).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveValue(
      job.applicationUrl,
    );
    expect(screen.getByRole("textbox", { name: /Original post URL/ })).toHaveValue(job.url);
  });

  it("does not infer equality for a missing application URL", () => {
    render(
      <ModerationJobEditForm
        job={{ ...job, applicationUrl: "" }}
        seasons={[]}
        universities={[]}
      />,
    );

    expect(
      screen.getByRole("checkbox", {
        name: "Application URL is the same as the original post URL",
      }),
    ).not.toBeChecked();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "Application URL (optional)" })).toHaveValue("");
  });

  it("contains native date inputs within their grid columns on iOS WebKit", () => {
    render(<ModerationJobEditForm job={job} seasons={[]} universities={[]} />);

    for (const dateInput of [screen.getByLabelText("Deadline"), screen.getByLabelText("Job posted")]) {
      expect(dateInput).toHaveClass("min-w-0", "p-0");
      expect(dateInput).not.toHaveClass("px-3", "py-1");
      expect(dateInput.parentElement).toHaveClass("h-9", "overflow-hidden", "px-3", "py-1");
    }
  });

  it("restores a priority-then-rolling policy without adding a separate form row", () => {
    const { container } = render(
      <ModerationJobEditForm
        job={{ ...job, deadlineIsPriority: true }}
        seasons={[]}
        universities={[]}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Deadline policy: Priority, then rolling" }),
    ).toBeInTheDocument();
    expect(container.querySelector("input[name='deadlineIsPriority']")).toHaveValue("true");
  });
});

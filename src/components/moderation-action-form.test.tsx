import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ModerationActionForm } from "@/components/moderation-action-form";

vi.mock("@/app/actions/jobs", () => ({
  approveJobAction: vi.fn(),
  archiveJobAction: vi.fn(),
  reopenJobAction: vi.fn(),
  rejectJobAction: vi.fn(),
  republishJobAction: vi.fn(),
}));

describe("ModerationActionForm", () => {
  it("renders recoverable moderation feedback", () => {
    render(
      <ModerationActionForm
        action="approve"
        jobId="550e8400-e29b-41d4-a716-446655440000"
        initialState={{
          status: "error",
          message: "This job changed or you no longer have permission. Refresh and try again.",
        }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("This job changed");
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  });

  it("renders recovery actions for rejected and archived jobs", () => {
    const view = render(
      <ModerationActionForm
        action="reopen"
        jobId="550e8400-e29b-41d4-a716-446655440000"
      />,
    );
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();

    view.rerender(
      <ModerationActionForm
        action="republish"
        jobId="550e8400-e29b-41d4-a716-446655440000"
      />,
    );
    expect(screen.getByRole("button", { name: "Republish" })).toBeInTheDocument();
  });
});

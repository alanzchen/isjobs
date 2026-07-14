import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ApplicationStatusForm } from "@/components/application-status-form";

vi.mock("@/app/actions/applications", () => ({
  updateApplicationStatusAction: vi.fn(),
}));

describe("ApplicationStatusForm", () => {
  it("renders recoverable action feedback and labelled controls", () => {
    render(
      <ApplicationStatusForm
        applicationId="550e8400-e29b-41d4-a716-446655440000"
        initialStatus="applied"
        initialState={{ status: "error", message: "Application changed before this update completed" }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Application changed before this update completed",
    );
    expect(screen.getByRole("heading", { name: "Add update or note", level: 2 })).toBeInTheDocument();
    expect(
      screen.getByText("Record a status change or add context to the timeline."),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("applied");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveAttribute("maxlength", "5000");
    expect(screen.getByRole("button", { name: "Save update" })).toBeInTheDocument();
  });
});

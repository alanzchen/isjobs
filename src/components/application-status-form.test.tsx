import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ApplicationStatusForm } from "@/components/application-status-form";

vi.mock("@/app/actions/applications", () => ({
  updateApplicationStatusAction: vi.fn(),
}));

describe("ApplicationStatusForm", () => {
  it("submits the observed snapshot separately from an intentional status correction", () => {
    const { container } = render(
      <ApplicationStatusForm
        applicationId="550e8400-e29b-41d4-a716-446655440000"
        initialStatus="offer"
        initialUpdatedAt="2026-05-07T00:00:00.000Z"
      />,
    );
    const form = container.querySelector("form")!;
    const initialData = new FormData(form);
    expect(initialData.get("status")).toBe("offer");
    expect(initialData.get("observedStatus")).toBe("offer");
    expect(initialData.get("expectedUpdatedAt")).toBe("2026-05-07T00:00:00.000Z");

    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), {
      target: { value: "applied" },
    });
    const correctionData = new FormData(form);
    expect(correctionData.get("status")).toBe("applied");
    expect(correctionData.get("observedStatus")).toBe("offer");
  });

  it("refreshes the dropdown and its observed snapshot together", () => {
    const applicationId = "550e8400-e29b-41d4-a716-446655440000";
    const { container, rerender } = render(
      <ApplicationStatusForm
        applicationId={applicationId}
        initialStatus="applied"
        initialUpdatedAt="2026-05-07T00:00:00.000Z"
      />,
    );

    rerender(
      <ApplicationStatusForm
        applicationId={applicationId}
        initialStatus="offer"
        initialUpdatedAt="2026-05-08T00:00:00.000Z"
      />,
    );

    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("offer");
    const refreshedData = new FormData(container.querySelector("form")!);
    expect(refreshedData.get("status")).toBe("offer");
    expect(refreshedData.get("observedStatus")).toBe("offer");
    expect(refreshedData.get("expectedUpdatedAt")).toBe("2026-05-08T00:00:00.000Z");
  });

  it("renders recoverable action feedback and labelled controls", () => {
    render(
      <ApplicationStatusForm
        applicationId="550e8400-e29b-41d4-a716-446655440000"
        initialStatus="applied"
        initialUpdatedAt="2026-05-07T00:00:00.000Z"
        initialState={{ status: "error", message: "Application changed before this update completed" }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Application changed before this update completed",
    );
    expect(screen.getByRole("heading", { name: "Add update or note", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Status" })).toHaveValue("applied");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveAttribute("maxlength", "5000");
    expect(screen.getByRole("button", { name: "Save update" })).toBeInTheDocument();
  });

  it("keeps the compact task heading without repetitive helper copy", () => {
    render(
      <ApplicationStatusForm
        applicationId="550e8400-e29b-41d4-a716-446655440000"
        initialStatus="applied"
        initialUpdatedAt="2026-05-07T00:00:00.000Z"
      />,
    );

    expect(
      screen.queryByText("Record a status change or add context to the timeline."),
    ).not.toBeInTheDocument();
  });

  it("groups the save action at the end of the update fields", () => {
    render(
      <ApplicationStatusForm
        applicationId="550e8400-e29b-41d4-a716-446655440000"
        initialStatus="applied"
        initialUpdatedAt="2026-05-07T00:00:00.000Z"
      />,
    );

    expect(screen.getByRole("group", { name: "Update actions" })).toContainElement(
      screen.getByRole("button", { name: "Save update" }),
    );
  });
});

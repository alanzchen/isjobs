import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobDeadlineField } from "@/components/job-deadline-field";

describe("JobDeadlineField", () => {
  it("keeps the resting form compact and commits a priority policy from the sheet", () => {
    const { container } = render(
      <JobDeadlineField
        id="deadline"
        defaultDeadline="2026-08-15"
        defaultIsPriority={false}
      />,
    );

    expect(screen.getByLabelText("Deadline")).toHaveValue("2026-08-15");
    expect(
      screen.getByRole("button", { name: "Deadline policy: Final deadline" }),
    ).toHaveTextContent("Final deadline");
    expect(container.querySelector("input[name='deadlineIsPriority']")).toHaveValue("false");

    fireEvent.click(
      screen.getByRole("button", { name: "Deadline policy: Final deadline" }),
    );

    expect(screen.getByRole("dialog", { name: "Deadline policy" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Priority, then rolling/ }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(
      screen.getByRole("button", { name: "Deadline policy: Priority, then rolling" }),
    ).toHaveTextContent("Priority, then rolling");
    expect(container.querySelector("input[name='deadlineIsPriority']")).toHaveValue("true");
  });

  it("clearing the date removes and resets the priority policy", () => {
    const { container } = render(
      <JobDeadlineField
        id="deadline"
        defaultDeadline="2026-08-15"
        defaultIsPriority
      />,
    );

    expect(
      screen.getByRole("button", { name: "Deadline policy: Priority, then rolling" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Deadline"), { target: { value: "" } });

    expect(screen.queryByRole("button", { name: /Deadline policy:/ })).not.toBeInTheDocument();
    expect(container.querySelector("input[name='deadlineIsPriority']")).toHaveValue("false");
  });

  it("shows deadline and policy errors against the date field", () => {
    render(
      <JobDeadlineField
        id="deadline"
        defaultDeadline=""
        defaultIsPriority={false}
        error="Enter a deadline date before marking it as priority"
      />,
    );

    expect(screen.getByLabelText("Deadline")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Deadline")).toHaveAccessibleDescription(
      "Enter a deadline date before marking it as priority",
    );
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { JobFilters } from "@/components/job-filters";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push }),
}));

vi.mock("@/app/actions/job-filters", () => ({
  deleteSavedJobFilterAction: vi.fn(),
  saveJobFilterAction: vi.fn(),
}));

describe("JobFilters", () => {
  it("uses one disclosure control and gives search an accessible name", () => {
    const { container } = render(<JobFilters basePath="/seasons/2025" />);

    expect(screen.getAllByRole("button", { name: "Filters" })).toHaveLength(1);
    expect(container.querySelector("summary")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("searchbox", { name: "Search jobs" })).toBeInTheDocument();
  });

  it("stages search and checkbox filters in one GET form without navigating", () => {
    render(
      <JobFilters
        basePath="/seasons/2025"
        q="systems"
        types={["Assistant Professor"]}
        regions={["Europe"]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Filters/ }));
    const checkbox = screen.getByRole("checkbox", { name: "Associate Professor" });
    checkbox.focus();
    fireEvent.click(checkbox);
    expect(checkbox).toHaveFocus();
    expect(navigation.push).not.toHaveBeenCalled();

    const form = screen.getByRole("searchbox", { name: "Search jobs" }).closest("form");
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/seasons/2025");
    expect(form?.querySelector('[name="page"]')).not.toBeInTheDocument();
    const data = new FormData(form!);
    expect(data.get("q")).toBe("systems");
    expect(data.getAll("type")).toEqual(["Assistant Professor", "Associate Professor"]);
    expect(data.getAll("region")).toEqual(["Europe"]);
    expect(screen.getByRole("button", { name: "Show results" })).toBeInTheDocument();
  });

  it("preserves the season base path in saved-filter mutations", () => {
    const { container } = render(
      <JobFilters
        canSave
        basePath="/seasons/2025"
        savedFilters={[
          {
            id: "filter_1",
            userId: "user_1",
            name: "Europe",
            q: "",
            types: [],
            regions: ["Europe"],
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
          },
        ]}
      />,
    );

    expect(container.querySelectorAll('input[name="basePath"][value="/seasons/2025"]')).toHaveLength(2);
  });
});

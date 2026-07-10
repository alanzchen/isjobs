import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { JobFilters } from "@/components/job-filters";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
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

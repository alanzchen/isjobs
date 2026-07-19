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
  it("renders a compact filter toolbar with accessible dropdown controls", () => {
    const { container } = render(<JobFilters basePath="/seasons/2025" />);

    expect(screen.getByRole("searchbox", { name: "Search jobs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Type" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Region" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tenure track" })).toBeInTheDocument();
    expect(container.querySelector("summary")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Type" }));
    expect(screen.getByRole("button", { name: "Type" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: "Assistant Professor" })).toBeInTheDocument();
  });

  it("anchors the left-column tenure-track menu inside the mobile viewport", () => {
    render(<JobFilters basePath="/seasons/2025" />);

    fireEvent.click(screen.getByRole("button", { name: "Tenure track" }));

    const panel = screen.getByRole("group", { name: "Tenure track" });
    expect(panel).toHaveClass("left-0");
    expect(panel).not.toHaveClass("right-0");
  });

  it("stages search and checkbox filters in one GET form without navigating", () => {
    render(
      <JobFilters
        basePath="/seasons/2025"
        q="systems"
        types={["Assistant Professor"]}
        regions={["Europe"]}
        tenureTracks={["tenure_track"]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Type, 1 selected" }));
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
    expect(data.getAll("tenureTrack")).toEqual(["tenure_track"]);
    fireEvent.click(screen.getByRole("button", { name: "Tenure track, 1 selected" }));
    expect(screen.getByRole("checkbox", { name: "Tenure Track" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Show results" })).toBeInTheDocument();
  });

  it("resets staged controls when applied URL filters change", () => {
    const { rerender } = render(
      <JobFilters
        basePath="/seasons/2025"
        q="systems"
        types={["Assistant Professor"]}
        regions={["Europe"]}
        tenureTracks={["tenure_track"]}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Search jobs" }), {
      target: { value: "stale draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Type, 1 selected" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Assistant Professor" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Associate Professor" }));
    fireEvent.click(screen.getByRole("button", { name: "Region, 1 selected" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Europe" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Asia" }));
    fireEvent.click(screen.getByRole("button", { name: "Tenure track, 1 selected" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Tenure Track" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Unsure" }));

    rerender(
      <JobFilters
        basePath="/seasons/2025"
        q="analytics"
        types={["Teaching Faculty"]}
        regions={["North America"]}
        tenureTracks={["non_tenure_track"]}
      />,
    );

    const form = screen.getByRole("searchbox", { name: "Search jobs" }).closest("form");
    expect(Array.from(new FormData(form!).entries())).toEqual([
      ["q", "analytics"],
      ["type", "Teaching Faculty"],
      ["region", "North America"],
      ["tenureTrack", "non_tenure_track"],
    ]);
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
            tenureTracks: ["tenure_track"],
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
          },
        ]}
      />,
    );

    expect(container.querySelectorAll('input[name="basePath"][value="/seasons/2025"]')).toHaveLength(2);
  });

  it("preserves nondefault sorting in filter submissions, clear, and saved-filter links", () => {
    render(
      <JobFilters
        canSave
        basePath="/seasons/2025"
        q="systems"
        regions={["Europe"]}
        tenureTracks={["tenure_track"]}
        sort={{ key: "posted", direction: "asc" }}
        savedFilters={[
          {
            id: "filter_1",
            userId: "user_1",
            name: "Asia",
            q: "",
            types: [],
            regions: ["Asia"],
            tenureTracks: ["non_tenure_track"],
            createdAt: "2026-05-01T00:00:00.000Z",
            updatedAt: "2026-05-01T00:00:00.000Z",
          },
        ]}
      />,
    );

    const form = screen.getByRole("searchbox", { name: "Search jobs" }).closest("form");
    const data = new FormData(form!);
    expect(data.get("sort")).toBe("posted");
    expect(data.get("direction")).toBe("asc");
    expect(data.get("page")).toBeNull();
    const saveForm = screen.getByRole("button", { name: "Save filter" }).closest("form");
    const saveData = new FormData(saveForm!);
    expect(saveData.get("sort")).toBe("posted");
    expect(saveData.get("direction")).toBe("asc");
    expect(saveData.getAll("tenureTrack")).toEqual(["tenure_track"]);
    expect(screen.getByRole("link", { name: "Clear all" })).toHaveAttribute(
      "href",
      "/seasons/2025?sort=posted&direction=asc",
    );
    expect(screen.getByRole("link", { name: "Asia" })).toHaveAttribute(
      "href",
      "/seasons/2025?region=Asia&tenureTrack=non_tenure_track&sort=posted&direction=asc",
    );
  });

  it("closes dropdowns on Escape within the menu and outside pointer interaction", () => {
    render(<JobFilters basePath="/seasons/2025" />);

    const typeButton = screen.getByRole("button", { name: "Type" });
    fireEvent.click(typeButton);
    const typeCheckbox = screen.getByRole("checkbox", { name: "Assistant Professor" });
    typeCheckbox.focus();

    fireEvent.keyDown(typeCheckbox, { key: "Escape" });
    expect(screen.queryByRole("checkbox", { name: "Assistant Professor" })).not.toBeInTheDocument();
    expect(typeButton).toHaveFocus();

    const regionButton = screen.getByRole("button", { name: "Region" });
    fireEvent.click(regionButton);
    expect(screen.getByRole("checkbox", { name: "Europe" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("searchbox", { name: "Search jobs" }));
    expect(screen.queryByRole("checkbox", { name: "Europe" })).not.toBeInTheDocument();
  });

  it("does not intercept Escape from the search field", () => {
    render(<JobFilters basePath="/seasons/2025" />);

    fireEvent.click(screen.getByRole("button", { name: "Type" }));
    const search = screen.getByRole("searchbox", { name: "Search jobs" });
    search.focus();

    expect(fireEvent.keyDown(search, { key: "Escape" })).toBe(true);
    expect(search).toHaveFocus();
    expect(screen.getByRole("checkbox", { name: "Assistant Professor" })).toBeInTheDocument();
  });

  it("makes each active filter independently removable", () => {
    render(
      <JobFilters
        basePath="/seasons/2025"
        q="systems"
        regions={["Europe"]}
        tenureTracks={["tenure_track"]}
      />,
    );

    expect(screen.getByRole("link", { name: "Remove Search: systems filter" })).toHaveAttribute(
      "href",
      "/seasons/2025?region=Europe&tenureTrack=tenure_track",
    );
    expect(screen.getByRole("link", { name: "Remove Europe filter" })).toHaveAttribute(
      "href",
      "/seasons/2025?q=systems&tenureTrack=tenure_track",
    );
    expect(screen.getByRole("link", { name: "Remove Tenure Track filter" })).toHaveAttribute(
      "href",
      "/seasons/2025?q=systems&region=Europe",
    );
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrackerSeasonSwitcher } from "@/components/tracker-season-switcher";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

describe("TrackerSeasonSwitcher", () => {
  it("labels the native season control and marks the current season in text", () => {
    render(
      <TrackerSeasonSwitcher
        seasons={[{ slug: "2026" }, { slug: "2025" }]}
        selectedSeasonSlug="2025"
        currentSeasonSlug="2026"
      />,
    );

    const select = screen.getByRole("combobox", { name: "Season" });
    expect(select).toHaveValue("2025");
    expect(select).toHaveClass("w-full", "h-11", "text-base", "sm:h-9", "sm:text-sm");
    expect(screen.getByRole("option", { name: "2026-27 (Current)" })).toHaveTextContent(
      "2026-27 (Current)",
    );
    expect(screen.getByRole("option", { name: "2025-26" })).toBeInTheDocument();
  });

  it("switches trackers with an explicit canonical URL and drops pagination", () => {
    push.mockClear();
    render(
      <TrackerSeasonSwitcher
        seasons={[{ slug: "2026" }, { slug: "2025" }]}
        selectedSeasonSlug="2026"
        currentSeasonSlug="2026"
      />,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Season" }), {
      target: { value: "2025" },
    });

    expect(push).toHaveBeenCalledWith("/dashboard/tracker?season=2025");
  });
});

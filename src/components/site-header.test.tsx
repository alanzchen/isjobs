import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteHeader } from "@/components/site-header";

const navigationState = vi.hoisted(() => ({
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationState.pathname,
}));

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: () => <button type="button">Toggle theme</button>,
}));

describe("SiteHeader", () => {
  it("keeps desktop navigation hidden on mobile and opens a focus-managed sidebar menu", async () => {
    navigationState.pathname = "/";
    render(<SiteHeader currentSeasonSlug="2025" />);

    expect(screen.getByRole("navigation", { name: "Desktop" })).toHaveClass("hidden", "sm:flex");
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveClass("sm:hidden");
    expect(screen.queryByRole("dialog", { name: "Site menu" })).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(trigger);

    expect(screen.getByRole("status")).toHaveTextContent("Opening menu…");
    const menu = await screen.findByRole("dialog", { name: "Site menu" });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(menu).toHaveClass("sm:hidden");
    expect(within(menu).getByRole("link", { name: "2025 Jobs" })).toHaveAttribute(
      "href",
      "/seasons/2025",
    );
    expect(within(menu).getByRole("link", { name: "Seasons" })).toHaveAttribute("href", "/seasons");
    expect(within(menu).getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
    expect(within(menu).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    await waitFor(() => {
      expect(within(menu).getByRole("button", { name: "Close menu" })).toHaveFocus();
    });
    expect(screen.queryByRole("button", { name: "Close menu backdrop" })).not.toBeInTheDocument();

    const seasonLink = within(menu).getByRole("link", { name: "2025 Jobs" });
    seasonLink.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(seasonLink);
    expect(screen.queryByRole("dialog", { name: "Site menu" })).not.toBeInTheDocument();

    fireEvent.click(trigger);

    const reopenedMenu = await screen.findByRole("dialog", { name: "Site menu" });
    await waitFor(() => {
      expect(within(reopenedMenu).getByRole("button", { name: "Close menu" })).toHaveFocus();
    });
    fireEvent.click(within(reopenedMenu).getByRole("button", { name: "Close menu" }));

    expect(screen.queryByRole("dialog", { name: "Site menu" })).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("links to past years from the top navigation", () => {
    navigationState.pathname = "/";
    render(<SiteHeader currentSeasonSlug="2025" />);

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole("link", {
        name: "Seasons",
      }),
    ).toHaveAttribute("href", "/seasons");
    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole("link", {
        name: "Docs",
      }),
    ).toHaveAttribute("href", "/docs");
  });

  it("labels the current season jobs link by year", () => {
    navigationState.pathname = "/";
    render(<SiteHeader currentSeasonSlug="2025" />);

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole("link", {
        name: "2025 Jobs",
      }),
    ).toHaveAttribute("href", "/seasons/2025");
    expect(screen.queryByRole("link", { name: "Jobs" })).not.toBeInTheDocument();
  });

  it("marks the current season jobs link active on the current season page", () => {
    navigationState.pathname = "/seasons/2025";
    render(<SiteHeader currentSeasonSlug="2025" />);

    const desktopNav = screen.getByRole("navigation", { name: "Desktop" });
    expect(within(desktopNav).getByRole("link", { name: "2025 Jobs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Seasons" })).not.toHaveAttribute("aria-current");
  });

  it("marks Seasons active only on the season archive page", () => {
    navigationState.pathname = "/seasons";
    render(<SiteHeader currentSeasonSlug="2025" />);

    const desktopNav = screen.getByRole("navigation", { name: "Desktop" });
    expect(within(desktopNav).getByRole("link", { name: "Seasons" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "2025 Jobs" })).not.toHaveAttribute("aria-current");
  });

  it("marks Docs active on the documentation page", () => {
    navigationState.pathname = "/docs";
    render(<SiteHeader currentSeasonSlug="2025" />);

    const desktopNav = screen.getByRole("navigation", { name: "Desktop" });
    expect(within(desktopNav).getByRole("link", { name: "Docs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Seasons" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(desktopNav).getByRole("link", { name: "2025 Jobs" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SiteHeader } from "@/components/site-header";
import type { PublicUser } from "@/lib/db/types";

const navigationState = vi.hoisted(() => ({
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationState.pathname,
}));

vi.mock("@/components/theme-toggle", () => ({
  ThemeToggle: () => <button type="button">Toggle theme</button>,
}));

const user: PublicUser = {
  id: "user_1",
  name: "ISJobs Demo",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

describe("SiteHeader", () => {
  it("keeps desktop navigation hidden on mobile and opens a focus-managed sidebar menu", async () => {
    navigationState.pathname = "/";
    render(<SiteHeader currentSeasonSlug="2025" />);

    expect(screen.getByRole("navigation", { name: "Desktop" })).toHaveClass("hidden", "sm:flex");
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveClass("h-11", "sm:hidden");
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
    expect(within(menu).getByRole("button", { name: "Close menu" })).toHaveClass("h-11", "w-11");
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

  it("puts the authenticated workspace and account actions in the mobile drawer", async () => {
    navigationState.pathname = "/dashboard/tracker";
    render(<SiteHeader currentSeasonSlug="2025" showModeration user={user} />);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));

    const menu = await screen.findByRole("dialog", { name: "Site menu" });
    expect(within(menu).getByText("ISJobs Demo")).toBeInTheDocument();
    expect(within(menu).getByText("Member")).toBeInTheDocument();

    const workspace = within(menu).getByRole("navigation", { name: "Workspace" });
    expect(within(workspace).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    const trackerLink = within(workspace).getByRole("link", { name: "Tracker" });
    expect(trackerLink).toHaveAttribute("aria-current", "page");
    expect(trackerLink).toHaveClass("min-h-11");
    expect(within(workspace).getByRole("link", { name: "Submissions" })).toHaveAttribute(
      "href",
      "/dashboard/submissions",
    );
    expect(within(workspace).getByRole("link", { name: "Account" })).toHaveAttribute(
      "href",
      "/dashboard/settings",
    );
    expect(within(workspace).getByRole("link", { name: "Moderation" })).toHaveAttribute(
      "href",
      "/moderation/jobs",
    );
    expect(within(workspace).queryByRole("link", { name: "User admin" })).not.toBeInTheDocument();
    expect(within(workspace).getByRole("link", { name: "Post a public job" })).toHaveAttribute(
      "href",
      "/dashboard/jobs/new",
    );

    const site = within(menu).getByRole("navigation", { name: "Site" });
    expect(within(site).getByRole("link", { name: "2025 Jobs" })).toHaveAttribute(
      "href",
      "/seasons/2025",
    );
    expect(within(menu).getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
    expect(within(menu).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("keeps protected workspace destinations out of a member's mobile drawer", async () => {
    navigationState.pathname = "/dashboard";
    render(<SiteHeader currentSeasonSlug="2025" user={user} />);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));

    const workspace = within(await screen.findByRole("dialog", { name: "Site menu" })).getByRole(
      "navigation",
      { name: "Workspace" },
    );
    expect(within(workspace).queryByRole("link", { name: "Moderation" })).not.toBeInTheDocument();
    expect(within(workspace).queryByRole("link", { name: "User admin" })).not.toBeInTheDocument();
  });

  it("shows user administration in the mobile drawer only to admins", async () => {
    navigationState.pathname = "/admin/users";
    render(<SiteHeader currentSeasonSlug="2025" user={{ ...user, role: "admin" }} />);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));

    const workspace = within(await screen.findByRole("dialog", { name: "Site menu" })).getByRole(
      "navigation",
      { name: "Workspace" },
    );
    expect(within(workspace).getByRole("link", { name: "Moderation" })).toBeInTheDocument();
    expect(within(workspace).getByRole("link", { name: "User admin" })).toHaveAttribute(
      "aria-current",
      "page",
    );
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

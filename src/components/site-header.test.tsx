import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SiteHeader, SiteHeaderRequestContent } from "@/components/site-header";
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SiteHeader", () => {
  it("keeps public mobile navigation usable before hydration", () => {
    const markup = renderToStaticMarkup(<SiteHeader />);

    expect(markup).toContain("<details");
    expect(markup).toContain('href="/jobs"');
    expect(markup).toContain('href="/universities"');
    expect(markup).toContain('href="/seasons"');
    expect(markup).toContain('href="/sign-in"');
  });

  it("keeps a cold native menu open while the enhanced drawer loads", async () => {
    let idleCallback: IdleRequestCallback | undefined;
    const requestIdleCallback = vi.fn((callback: IdleRequestCallback) => {
      idleCallback = callback;
      return 1;
    });
    const cancelIdleCallback = vi.fn();
    const matchMedia = vi.fn().mockReturnValue({ matches: true });
    vi.stubGlobal("matchMedia", matchMedia);
    vi.stubGlobal("requestIdleCallback", requestIdleCallback);
    vi.stubGlobal("cancelIdleCallback", cancelIdleCallback);

    navigationState.pathname = "/";
    const { unmount } = render(<SiteHeader currentSeasonSlug="2025" />);

    expect(screen.getByRole("navigation", { name: "Desktop" })).toHaveClass("hidden", "md:flex");
    expect(screen.getByText("Menu", { selector: "summary" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Site menu" })).not.toBeInTheDocument();
    expect(matchMedia).toHaveBeenCalledWith("(max-width: 767px)");
    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 1_000 });

    const summary = screen.getByText("Menu", { selector: "summary" });
    const details = summary.closest("details");
    expect(details).not.toBeNull();

    fireEvent.pointerDown(summary);
    if (details) {
      details.open = true;
      fireEvent(details, new Event("toggle"));
    }
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    const menu = await screen.findByRole("dialog", { name: "Site menu" });
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-label="Open menu"]');
    expect(trigger).not.toBeNull();
    if (!trigger) throw new Error("Expected the enhanced mobile-menu trigger");
    expect(trigger).toHaveClass("h-11", "md:hidden");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveAttribute("aria-controls", "mobile-site-menu");
    expect(menu).toHaveClass("md:hidden");
    expect(within(menu).getByRole("link", { name: "2025 Jobs" })).toHaveAttribute(
      "href",
      "/seasons/2025",
    );
    expect(within(menu).getByRole("link", { name: "Seasons" })).toHaveAttribute("href", "/seasons");
    expect(within(menu).getByRole("link", { name: "Universities" })).toHaveAttribute(
      "href",
      "/universities",
    );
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

    unmount();
    expect(cancelIdleCallback).toHaveBeenCalledWith(1);
    expect(idleCallback).toBeDefined();
  });

  it("links to past years from the top navigation", () => {
    navigationState.pathname = "/";
    render(<SiteHeader currentSeasonSlug="2025" />);

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole("link", {
        name: "Universities",
      }),
    ).toHaveAttribute("href", "/universities");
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
    render(
      <SiteHeader
        currentSeasonSlug="2025"
        moderationAttentionCount={6}
        showModeration
        user={user}
      />,
    );

    const desktopNavigation = screen.getByRole("navigation", { name: "Desktop" });
    const modLink = within(desktopNavigation).getByRole("link", {
      name: "Mod, 6 items requiring attention",
    });
    expect(modLink).toHaveAttribute("href", "/moderation/jobs");
    expect(modLink.querySelector('[aria-hidden="true"]')).toHaveTextContent("6");
    expect(modLink.querySelector('[aria-hidden="true"]')).toHaveClass(
      "rounded-full",
      "bg-destructive",
    );

    const trigger = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(trigger);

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
    const mobileModerationLink = within(workspace).getByRole("link", {
      name: "Moderation, 6 items requiring attention",
    });
    expect(mobileModerationLink).toHaveAttribute("href", "/moderation/jobs");
    expect(within(mobileModerationLink).getByText("6")).toHaveAttribute(
      "aria-hidden",
      "true",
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

  it("keeps an open mobile menu mounted when request navigation arrives", async () => {
    navigationState.pathname = "/dashboard";
    const { rerender } = render(
      <SiteHeader desktopNavigation={<span>Public navigation</span>} />,
    );

    const trigger = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog", { name: "Site menu" })).toBeInTheDocument();

    rerender(
      <SiteHeader
        desktopNavigation={(
          <SiteHeaderRequestContent
            currentSeasonSlug="2025"
            showModeration
            user={user}
          />
        )}
      />,
    );

    const menu = await screen.findByRole("dialog", { name: "Site menu" });
    await waitFor(() => expect(within(menu).getByText("ISJobs Demo")).toBeInTheDocument());
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(within(menu).getByRole("navigation", { name: "Workspace" })).toBeInTheDocument();
  });

  it("keeps protected workspace destinations out of a member's mobile drawer", async () => {
    navigationState.pathname = "/dashboard";
    render(<SiteHeader currentSeasonSlug="2025" user={user} />);

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).queryByRole(
        "link",
        { name: "Mod" },
      ),
    ).not.toBeInTheDocument();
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

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole(
        "link",
        { name: "Mod" },
      ),
    ).toHaveAttribute("href", "/moderation/jobs");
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

  it("keeps the Mod link active across nested moderation views", () => {
    navigationState.pathname = "/moderation/jobs/suggestions";
    render(<SiteHeader currentSeasonSlug="2025" showModeration user={user} />);

    expect(
      within(screen.getByRole("navigation", { name: "Desktop" })).getByRole(
        "link",
        { name: "Mod" },
      ),
    ).toHaveAttribute("aria-current", "page");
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

  it("marks Universities active across directory and profile pages", () => {
    navigationState.pathname = "/universities/example-university";
    render(<SiteHeader currentSeasonSlug="2025" />);

    const desktopNav = screen.getByRole("navigation", { name: "Desktop" });
    expect(within(desktopNav).getByRole("link", { name: "Universities" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(desktopNav).getByRole("link", { name: "Seasons" })).not.toHaveAttribute(
      "aria-current",
    );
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

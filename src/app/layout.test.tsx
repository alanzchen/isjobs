import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RootLayout, { RequestSiteHeader } from "@/app/layout";
import { getCurrentUser } from "@/lib/auth";
import { userHasSeasonModeratorGrant } from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { getPublicCurrentSeason } from "@/lib/public-data";

vi.mock("@/components/site-header", () => ({
  SiteHeader: ({
    desktopNavigation,
  }: {
    desktopNavigation?: React.ReactNode;
  }) => (
    <header>
      Header
      {desktopNavigation}
      <button type="button">Open menu</button>
    </header>
  ),
  PublicDesktopSiteHeaderNavigation: () => <span>Public navigation</span>,
  SiteHeaderRequestContent: ({
    currentSeasonSlug,
    showModeration,
  }: {
    currentSeasonSlug?: string;
    showModeration?: boolean;
  }) => (
    <span data-moderation={String(showModeration)} data-season={currentSeasonSlug}>
      Request navigation
    </span>
  ),
}));

vi.mock("@/components/theme-provider", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/db/queries", () => ({
  userHasSeasonModeratorGrant: vi.fn(async () => false),
}));

vi.mock("@/lib/public-data", () => ({
  getPublicCurrentSeason: vi.fn(async () => undefined),
}));

const user: PublicUser = {
  id: "user_1",
  name: "Maya Rao",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

describe("RootLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);
    vi.mocked(getPublicCurrentSeason).mockResolvedValue(undefined);
    vi.mocked(userHasSeasonModeratorGrant).mockResolvedValue(false);
  });

  it("provides skip navigation and public privacy guidance", async () => {
    const markup = renderToStaticMarkup(
      await RootLayout({
        children: <main id="main-content">Page content</main>,
      }),
    );

    expect(markup).toContain('href="#main-content"');
    expect(markup).toContain("Skip to main content");
    expect(markup).toContain("Private tracker data is visible only to your account");
    expect(markup).toContain('href="/seasons"');
    expect(markup).toContain("<button");
    expect(markup).toContain("Open menu</button>");
  });

  it("does not check moderation grants for a signed-out header", async () => {
    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="false"');
    expect(userHasSeasonModeratorGrant).not.toHaveBeenCalled();
  });

  it("passes a season moderator grant to the authenticated mobile menu", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(userHasSeasonModeratorGrant).mockResolvedValue(true);
    vi.mocked(getPublicCurrentSeason).mockResolvedValue({ slug: "2025" } as never);

    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="true"');
    expect(markup).toContain('data-season="2025"');
    expect(userHasSeasonModeratorGrant).toHaveBeenCalledWith("user_1");
  });

  it("uses an administrator role without making a redundant grant query", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, role: "admin" });

    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="true"');
    expect(userHasSeasonModeratorGrant).not.toHaveBeenCalled();
  });
});

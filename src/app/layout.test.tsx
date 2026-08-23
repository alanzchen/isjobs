import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import RootLayout, { metadata, RequestSiteHeader } from "@/app/layout";
import { getCurrentUser } from "@/lib/auth";
import {
  getModerationAttentionCounts,
  userHasSeasonModeratorGrant,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { getPublicCurrentSeason } from "@/lib/public-data";
import { getAppUrl } from "@/lib/app-url";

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
    moderationAttentionCount,
    showModeration,
  }: {
    currentSeasonSlug?: string;
    moderationAttentionCount?: number;
    showModeration?: boolean;
  }) => (
    <span
      data-attention={moderationAttentionCount}
      data-moderation={String(showModeration)}
      data-season={currentSeasonSlug}
    >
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
  getModerationAttentionCounts: vi.fn(async () => ({
    pendingJobs: 0,
    pendingSuggestions: 0,
  })),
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
    vi.mocked(getModerationAttentionCounts).mockResolvedValue({
      pendingJobs: 0,
      pendingSuggestions: 0,
    });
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
    expect(markup).toContain('href="/about"');
    expect(markup).toContain('href="/contact"');
    expect(markup).toContain('href="/privacy"');
    expect(markup).toContain('href="/developers"');
    expect(markup).toContain("<button");
    expect(markup).toContain("Open menu</button>");
  });

  it("publishes complete site identity and social metadata", () => {
    expect(metadata.metadataBase).toEqual(new URL(getAppUrl()));
    expect(metadata.openGraph).toMatchObject({
      type: "website",
      siteName: "IS Jobs",
      images: [expect.objectContaining({ url: "/opengraph-image" })],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/opengraph-image"],
    });
  });

  it("does not check moderation grants for a signed-out header", async () => {
    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="false"');
    expect(markup).toContain('data-attention="0"');
    expect(getModerationAttentionCounts).not.toHaveBeenCalled();
    expect(userHasSeasonModeratorGrant).not.toHaveBeenCalled();
  });

  it("does not query moderation attention counts for an unauthorized member", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);

    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="false"');
    expect(markup).toContain('data-attention="0"');
    expect(userHasSeasonModeratorGrant).toHaveBeenCalledWith("user_1");
    expect(getModerationAttentionCounts).not.toHaveBeenCalled();
  });

  it("passes a season moderator grant to the authenticated mobile menu", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(userHasSeasonModeratorGrant).mockResolvedValue(true);
    vi.mocked(getModerationAttentionCounts).mockResolvedValue({
      pendingJobs: 2,
      pendingSuggestions: 3,
    });
    vi.mocked(getPublicCurrentSeason).mockResolvedValue({ slug: "2025" } as never);

    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="true"');
    expect(markup).toContain('data-attention="5"');
    expect(markup).toContain('data-season="2025"');
    expect(getModerationAttentionCounts).toHaveBeenCalledWith(user);
    expect(userHasSeasonModeratorGrant).toHaveBeenCalledWith("user_1");
  });

  it("uses an administrator role without making a redundant grant query", async () => {
    const admin = { ...user, role: "admin" as const };
    vi.mocked(getCurrentUser).mockResolvedValue(admin);
    vi.mocked(getModerationAttentionCounts).mockResolvedValue({
      pendingJobs: 4,
      pendingSuggestions: 7,
    });

    const markup = renderToStaticMarkup(await RequestSiteHeader());

    expect(markup).toContain('data-moderation="true"');
    expect(markup).toContain('data-attention="11"');
    expect(getModerationAttentionCounts).toHaveBeenCalledWith(admin);
    expect(userHasSeasonModeratorGrant).not.toHaveBeenCalled();
  });
});

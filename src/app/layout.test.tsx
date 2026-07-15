import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import RootLayout from "@/app/layout";

vi.mock("@/components/site-header", () => ({
  SiteHeader: () => <header>Header</header>,
}));

vi.mock("@/components/theme-provider", () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => undefined),
}));

vi.mock("@/lib/public-data", () => ({
  getPublicCurrentSeason: vi.fn(async () => undefined),
}));

describe("RootLayout", () => {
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
  });
});

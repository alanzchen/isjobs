import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import AboutPage from "@/app/about/page";
import ContactPage from "@/app/contact/page";
import PrivacyPage from "@/app/privacy/page";
import {
  aboutPageContent,
  contactPageContent,
  informationPageTextLength,
  privacyPageContent,
} from "@/lib/site-content";

describe("trust anchor pages", () => {
  it.each([
    ["about", AboutPage, aboutPageContent],
    ["contact", ContactPage, contactPageContent],
    ["privacy", PrivacyPage, privacyPageContent],
  ])("publishes substantial %s information at a predictable route", (_name, Page, content) => {
    render(<Page />);

    expect(screen.getByRole("heading", { level: 1, name: content.title })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(content.sections.length);
    expect(informationPageTextLength(content)).toBeGreaterThan(500);
  });

  it("publishes public support routes without inventing private contact details", () => {
    render(<ContactPage />);

    expect(screen.getByRole("link", { name: "Find a season maintainer" })).toHaveAttribute(
      "href",
      "/seasons",
    );
    expect(screen.getByRole("link", { name: "Report a public software issue" })).toHaveAttribute(
      "href",
      "https://github.com/alanzchen/isjobs/issues",
    );
    expect(screen.getByText(/No postal address or phone-support number is published/i))
      .toBeInTheDocument();
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DocsPage, { metadata } from "@/app/docs/page";

describe("DocsPage", () => {
  it("guides candidates through finding, tracking, and contributing jobs", () => {
    render(<DocsPage />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: "How to use IS Jobs" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Find jobs that fit your search" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Keep your search organized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Help keep the shared list complete" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Your account and privacy" }),
    ).toBeInTheDocument();

    expect(screen.getByText("Your tracker is not public")).toBeInTheDocument();
    expect(screen.getByText("No account", { selector: "h3" })).toBeInTheDocument();
    expect(screen.getByText(/does not send email alerts or notifications/i)).toBeInTheDocument();
    expect(screen.getByText(/leave Keep private checked/i)).toBeInTheDocument();

    for (const link of screen.getAllByRole("link", { name: /Browse current jobs/i })) {
      expect(link).toHaveAttribute("href", "/jobs");
    }
    for (const link of screen.getAllByRole("link", { name: /Submit a missing job/i })) {
      expect(link).toHaveAttribute("href", "/jobs/new");
    }
    expect(screen.getByRole("link", { name: /View past seasons/i })).toHaveAttribute(
      "href",
      "/seasons",
    );
    expect(screen.getByRole("link", { name: /Add a private job/i })).toHaveAttribute(
      "href",
      "/dashboard/jobs/new?private=true",
    );
  });

  it("keeps MCP and API guidance optional and documents supported permissions", () => {
    render(<DocsPage />);

    expect(
      screen.getByRole("heading", { level: 2, name: "MCP & API setup" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/You can skip this section if you only use the website/i)).toBeInTheDocument();

    for (const permission of ["jobs:write", "tracker:read", "tracker:write"]) {
      expect(screen.getByText(permission)).toBeInTheDocument();
    }
    expect(screen.queryByText("jobs:read")).not.toBeInTheDocument();
    expect(screen.queryByText(/get_job/)).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: /Open API access settings/i })).toHaveAttribute(
      "href",
      "/dashboard/settings/api",
    );
    expect(screen.getByRole("link", { name: /View the API reference/i })).toHaveAttribute(
      "href",
      "/openapi.json",
    );
    expect(screen.getAllByText(/\/mcp/).length).toBeGreaterThan(0);
  });

  it("exports user-facing route metadata", () => {
    expect(metadata.title).toBe("How to use IS Jobs");
    expect(metadata.description).toMatch(/finding academic IS jobs/i);
  });
});

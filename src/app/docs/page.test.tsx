import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DocsPage, { metadata } from "@/app/docs/page";

describe("DocsPage", () => {
  it("documents permissions, trackers, MCP, and API setup on one public page", () => {
    render(<DocsPage />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: "IS Jobs documentation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Permissions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Trackers" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "MCP & API setup" }),
    ).toBeInTheDocument();

    for (const scope of ["jobs:read", "jobs:write", "tracker:read", "tracker:write"]) {
      expect(screen.getAllByText(scope).length).toBeGreaterThan(0);
    }

    expect(screen.getByRole("link", { name: "Open your private tracker" })).toHaveAttribute(
      "href",
      "/dashboard/tracker",
    );
    expect(screen.getByRole("link", { name: "Create a personal token" })).toHaveAttribute(
      "href",
      "/dashboard/settings/api",
    );
    expect(screen.getByRole("link", { name: "OpenAPI 3.1 document" })).toHaveAttribute(
      "href",
      "/openapi.json",
    );
    expect(screen.getByText("Private by design")).toBeInTheDocument();
    expect(screen.getAllByText(/\/mcp/).length).toBeGreaterThan(0);
  });

  it("exports distinct route metadata", () => {
    expect(metadata.title).toBe("Documentation");
  });
});

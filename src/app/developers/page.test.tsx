import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DevelopersPage, { metadata } from "@/app/developers/page";

describe("DevelopersPage", () => {
  it("makes every IS Jobs machine interface and onboarding path discoverable", () => {
    render(<DevelopersPage />);

    expect(screen.getByRole("heading", {
      level: 1,
      name: "IS Jobs API, MCP, WebMCP & developer guide",
    })).toBeInTheDocument();
    expect(screen.getByText("https://isjobs.xyz/api/v1/jobs")).toBeInTheDocument();
    expect(screen.getByText("https://isjobs.xyz/openapi.json")).toBeInTheDocument();
    expect(screen.getByText("https://isjobs.xyz/mcp")).toBeInTheDocument();
    expect(screen.getByText("Available on season and tracker-detail pages")).toBeInTheDocument();
    expect(screen.getByText("read_current_job_results", { selector: "code" })).toBeInTheDocument();
    expect(screen.getByText("update_current_tracker_application", { selector: "code" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read the official WebMCP documentation" })).toHaveAttribute(
      "href",
      "https://learn.chatgpt.com/docs/webmcp",
    );
    expect(screen.getByText(/Accounts are free and self-service/i)).toBeInTheDocument();
    expect(screen.getByText(/does not currently offer a separate write sandbox/i)).toBeInTheDocument();
    expect(screen.getByText(/No v1 REST operation is currently deprecated/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open self-service API access" })).toHaveAttribute(
      "href",
      "/dashboard/settings#api-access",
    );
  });

  it("uses the IS Jobs product name in developer metadata", () => {
    expect(metadata.title).toBe("IS Jobs API, MCP, WebMCP & developer guide");
    expect(metadata.description).toMatch(/IS Jobs REST API/i);
  });
});

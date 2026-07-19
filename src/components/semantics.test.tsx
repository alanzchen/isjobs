import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DashboardShell } from "@/components/dashboard-shell";
import { Badge } from "@/components/ui/badge";
import { Table, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PublicUser } from "@/lib/db/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

const user: PublicUser = {
  id: "user_1",
  name: "Maya Rao",
  role: "member",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

describe("navigation and table semantics", () => {
  it("labels dashboard navigation and exposes granted moderation", () => {
    render(
      <DashboardShell user={user} showModeration>
        <p>Dashboard content</p>
      </DashboardShell>,
    );

    const sidebar = screen.getByRole("complementary");
    expect(sidebar).toHaveClass("hidden", "sm:block");
    expect(sidebar.parentElement).toHaveClass("min-h-[calc(100dvh-3.5rem)]");
    expect(screen.getByRole("navigation", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute(
      "href",
      "/dashboard/settings",
    );
    expect(screen.queryByRole("link", { name: "Sign-in methods" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "API access" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Moderation" })).toHaveAttribute(
      "href",
      "/moderation/jobs",
    );
    expect(screen.getByRole("link", { name: "Post a public job" })).toHaveAttribute(
      "href",
      "/dashboard/jobs/new",
    );
  });

  it("marks table headers as column headers", () => {
    render(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Position</TableHead>
          </TableRow>
        </TableHeader>
      </Table>,
    );

    const table = screen.getByRole("table");
    expect(screen.getByRole("columnheader", { name: "Position" })).toHaveAttribute("scope", "col");
    expect(table.parentElement).toHaveClass("overflow-auto");
  });

  it("shows user administration only to admins", () => {
    const view = render(
      <DashboardShell user={user}>
        <p>Member content</p>
      </DashboardShell>,
    );
    expect(screen.queryByRole("link", { name: "User admin" })).not.toBeInTheDocument();

    view.rerender(
      <DashboardShell user={{ ...user, role: "admin" }}>
        <p>Admin content</p>
      </DashboardShell>,
    );
    expect(screen.getByRole("link", { name: "User admin" })).toHaveAttribute(
      "href",
      "/admin/users",
    );
  });

  it("renders badges as inline elements", () => {
    render(<Badge>Published</Badge>);

    expect(screen.getByText("Published").tagName).toBe("SPAN");
  });
});

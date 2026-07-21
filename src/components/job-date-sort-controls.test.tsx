import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  JobDateSortControls,
  JobDateTableHead,
} from "@/components/job-date-sort-controls";

const links = {
  deadline: "/seasons/2026",
  posted: "/seasons/2026?sort=posted&direction=asc",
  added: "/seasons/2026?sort=added&direction=desc",
};

describe("job date sort controls", () => {
  it("renders touch-sized mobile links with current and next directions", () => {
    render(
      <JobDateSortControls
        sort={{ key: "posted", direction: "desc" }}
        links={links}
        className="xl:hidden"
      />,
    );

    expect(
      screen.getByRole("navigation", { name: "Sort job openings by date" }),
    ).toHaveClass("xl:hidden");
    expect(screen.getByRole("link", { name: "Sort by Deadline, ascending" })).toHaveAttribute(
      "href",
      links.deadline,
    );
    expect(
      screen.getByRole("link", {
        name: "Job posted, currently descending; sort ascending",
      }),
    ).toHaveAttribute("href", links.posted);
    expect(screen.getByRole("link", { name: "Sort by Added to IS Jobs, descending" })).toHaveClass(
      "min-h-11",
    );
  });

  it("marks the active desktop date header and describes its next direction", () => {
    render(
      <table>
        <thead>
          <tr>
            <JobDateTableHead
              field="deadline"
              label="Deadline"
              sort={{ key: "deadline", direction: "asc" }}
              href="/seasons/2026?sort=deadline&direction=desc"
            />
            <JobDateTableHead
              field="posted"
              label="Job posted"
              sort={{ key: "deadline", direction: "asc" }}
              href="/seasons/2026?sort=posted&direction=desc"
            />
          </tr>
        </thead>
      </table>,
    );

    expect(screen.getByRole("columnheader", { name: /Deadline/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(
      screen.getByRole("link", { name: "Deadline, currently ascending; sort descending" }),
    ).toHaveAttribute("href", "/seasons/2026?sort=deadline&direction=desc");
    expect(
      screen.getByRole("link", { name: "Deadline, currently ascending; sort descending" }),
    ).toHaveClass("min-w-0", "max-w-full", "overflow-hidden");
    expect(screen.getByText("Deadline")).toHaveClass("min-w-0", "truncate");
    expect(screen.getByRole("columnheader", { name: /Job posted/ })).not.toHaveAttribute(
      "aria-sort",
    );
    expect(
      screen.getByRole("link", { name: "Sort by Job posted, descending" }),
    ).toBeInTheDocument();
  });

  it("retains aria-sort semantics without making a home-page header interactive", () => {
    render(
      <table>
        <thead>
          <tr>
            <JobDateTableHead
              field="added"
              label="Added to IS Jobs"
              sort={{ key: "added", direction: "desc" }}
            />
            <JobDateTableHead
              field="posted"
              label="Job posted"
              sort={{ key: "added", direction: "desc" }}
            />
          </tr>
        </thead>
      </table>,
    );

    expect(screen.getByRole("columnheader", { name: /Added to IS Jobs/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(
      screen.getByRole("columnheader", { name: "Job posted" }).querySelector("svg"),
    ).toBeNull();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

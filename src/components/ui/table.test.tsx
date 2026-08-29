import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Table } from "@/components/ui/table";

describe("Table", () => {
  it("opts into a labelled, keyboard-focusable scroll region", () => {
    render(
      <Table scrollRegionLabel="Example results table">
        <caption>Example results</caption>
        <tbody>
          <tr>
            <td>Result</td>
          </tr>
        </tbody>
      </Table>,
    );

    const region = screen.getByRole("region", { name: "Example results table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveClass("overflow-auto", "focus-visible:ring-2");
    expect(screen.getByRole("table", { name: "Example results" })).toBeInTheDocument();
  });

  it("does not add landmark semantics when no scroll-region label is provided", () => {
    render(
      <Table>
        <tbody>
          <tr>
            <td>Result</td>
          </tr>
        </tbody>
      </Table>,
    );

    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByRole("table").parentElement).not.toHaveAttribute("tabindex");
  });
});

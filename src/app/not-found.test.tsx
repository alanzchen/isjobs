import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import NotFound from "@/app/not-found";

describe("NotFound", () => {
  it("gives human and agent clients recovery indexes", () => {
    render(<NotFound />);

    expect(screen.getByRole("heading", { level: 1, name: "Page not found" }))
      .toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse jobs" })).toHaveAttribute(
      "href",
      "/jobs",
    );
    expect(screen.getByRole("link", { name: "Open the IS Jobs developer guide" }))
      .toHaveAttribute("href", "/developers");
    expect(screen.getByRole("link", { name: "Read the XML sitemap" }))
      .toHaveAttribute("href", "/sitemap.xml");
    expect(screen.getByRole("link", { name: "Read agent instructions" }))
      .toHaveAttribute("href", "/llms.txt");
  });
});

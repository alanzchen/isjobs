import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JackyLiangMemorialBanner } from "@/components/jacky-liang-memorial-banner";

describe("JackyLiangMemorialBanner", () => {
  it("shows the maintainer’s personal statement and the family fundraiser", () => {
    render(<JackyLiangMemorialBanner />);

    const banner = screen.getByRole("complementary", { name: "In memory of Jacky Liang" });
    expect(banner).toHaveTextContent("I’m Zenan Chen, the maintainer of ISJobs.");
    expect(banner).toHaveTextContent("I’m sharing this in my own name, not on behalf of ISJobs volunteers.");
    expect(within(banner).getByRole("link", { name: "Support Jacky’s family" })).toHaveAttribute(
      "href",
      "https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway",
    );
  });

  it("lets visitors dismiss the banner", () => {
    render(<JackyLiangMemorialBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss Jacky Liang memorial banner" }));
    expect(screen.queryByRole("complementary", { name: "In memory of Jacky Liang" })).not.toBeInTheDocument();
  });
});

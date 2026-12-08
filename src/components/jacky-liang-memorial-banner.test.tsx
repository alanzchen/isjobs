import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JackyLiangMemorialBanner } from "@/components/jacky-liang-memorial-banner";

describe("JackyLiangMemorialBanner", () => {
  it("shows the maintainer’s personal statement and the family fundraiser", () => {
    render(<JackyLiangMemorialBanner />);

    const banner = screen.getByRole("complementary", { name: "In memory of Jacky Liang" });
    expect(within(banner).getByRole("img", { name: "Portrait of Jacky Liang" })).toHaveAttribute(
      "src", "/memorial/jacky-liang.webp",
    );
    expect(banner).toHaveTextContent(
      "Jacky should have made it home safely. My heart goes out to his family. I stand with them as they grieve and seek justice for Jacky.",
    );
    expect(banner).toHaveTextContent(
      "If ISJobs has been helpful to you, please consider donating to support Jacky’s family.",
    );
    expect(banner).toHaveTextContent("Zenan Chen, ISJobs maintainer");
    expect(banner).not.toHaveTextContent("not on behalf of ISJobs volunteers");
    expect(within(banner).getByRole("link", { name: "donating to support Jacky’s family" })).toHaveAttribute(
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

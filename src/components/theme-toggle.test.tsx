import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ThemeToggle } from "@/components/theme-toggle";

const setTheme = vi.fn();

vi.mock("@/components/theme-provider", () => ({
  useTheme: () => ({
    resolvedTheme: "light",
    setTheme,
  }),
}));

describe("ThemeToggle", () => {
  it("announces and applies the next resolved theme", async () => {
    render(<ThemeToggle />);

    const toggle = await screen.findByRole("button", { name: "Switch to dark theme" });
    fireEvent.click(toggle);

    await waitFor(() => expect(setTheme).toHaveBeenCalledWith("dark"));
  });

  it("can show the current theme in the mobile menu", async () => {
    render(<ThemeToggle showCurrentTheme />);

    expect(await screen.findByRole("button", { name: "Switch to dark theme" })).toHaveTextContent(
      "Light",
    );
  });
});

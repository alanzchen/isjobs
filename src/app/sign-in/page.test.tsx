import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SignInContent } from "@/app/sign-in/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ mode, returnTo }: { mode: string; returnTo: string }) => (
    <div data-testid="auth-form" data-mode={mode} data-return-to={returnTo} />
  ),
}));

describe("SignInPage", () => {
  it("reassures users about their private tracker and return path", async () => {
    render(
      await SignInContent({
        searchParams: Promise.resolve({ returnTo: "/jobs/example" }),
      }),
    );
    expect(
      screen.getByText(
        "Sign in to save jobs and manage your private application tracker. You’ll return to the page you were viewing.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("auth-form")).toHaveAttribute(
      "data-return-to",
      "/jobs/example",
    );
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-mode", "sign-in");
  });
});

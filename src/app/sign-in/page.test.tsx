import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SignInPage from "@/app/sign-in/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ returnTo }: { returnTo: string }) => (
    <div data-testid="auth-form" data-return-to={returnTo} />
  ),
}));

describe("SignInPage", () => {
  it("reassures users about their private tracker and return path", async () => {
    render(
      await SignInPage({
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
    expect(screen.queryByText(/email|password/i)).not.toBeInTheDocument();
  });
});

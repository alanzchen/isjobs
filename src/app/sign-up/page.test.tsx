import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import SignUpPage from "@/app/sign-up/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ returnTo }: { returnTo: string }) => (
    <div data-testid="auth-form" data-return-to={returnTo} />
  ),
}));

describe("SignUpPage", () => {
  it("explains that the sole passkey has no recovery fallback", async () => {
    render(await SignUpPage({ searchParams: Promise.resolve({ returnTo: "/jobs/example" }) }));

    expect(
      screen.getByText(
        "Your passkey is the only way to access this account. There is no email or password fallback and no account recovery.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-return-to", "/jobs/example");
  });
});

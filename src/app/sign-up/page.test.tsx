import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SignUpContent } from "@/app/sign-up/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ mode, returnTo }: { mode: string; returnTo: string }) => (
    <div data-testid="auth-form" data-mode={mode} data-return-to={returnTo} />
  ),
}));

describe("SignUpPage", () => {
  it("recommends passkeys while explaining the password option and recovery limit", async () => {
    render(await SignUpContent({ searchParams: Promise.resolve({ returnTo: "/jobs/example" }) }));

    expect(
      screen.getByText(
        "A passkey is the recommended way to create your account. You can also use a username and password. There is no self-service account recovery or password reset.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-return-to", "/jobs/example");
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-mode", "sign-up");
  });
});

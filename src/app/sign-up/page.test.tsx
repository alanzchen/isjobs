import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SignUpContent } from "@/app/sign-up/page";

vi.mock("@/components/auth-form", () => ({
  AuthForm: ({ mode, returnTo }: { mode: string; returnTo: string }) => (
    <div data-testid="auth-form" data-mode={mode} data-return-to={returnTo} />
  ),
}));

describe("SignUpPage", () => {
  it("explains that both sign-in methods can belong to the same account", async () => {
    render(await SignUpContent({ searchParams: Promise.resolve({ returnTo: "/jobs/example" }) }));

    expect(
      screen.getByText(
        "A passkey is recommended, but you can start with either method and add the other later. Every method opens the same account and private tracker. After signing in, you can change your password and manage up to 10 passkeys. Credential changes require fresh verification and sign out your other browser sessions while keeping this browser signed in. IS Jobs cannot recover a locked-out account by email.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-return-to", "/jobs/example");
    expect(screen.getByTestId("auth-form")).toHaveAttribute("data-mode", "sign-up");
  });
});

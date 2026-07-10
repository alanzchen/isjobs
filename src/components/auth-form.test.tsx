import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AuthForm } from "@/components/auth-form";
import type { AuthActionState } from "@/lib/auth-validation";

const errorState: AuthActionState = {
  status: "error",
  message: "Check the highlighted fields and try again.",
  fieldErrors: {
    name: "Name must be at least 2 characters",
    email: "Enter a valid email address",
    password: "Password must be at least 8 characters",
  },
  values: { name: "M", email: "bad-email" },
};

describe("AuthForm", () => {
  it("renders accessible field and form errors without preserving passwords", () => {
    render(
      <AuthForm
        mode="sign-up"
        action={vi.fn(async () => errorState)}
        initialState={errorState}
        returnTo="/jobs/example"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Check the highlighted fields");
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByText(/8 to 72 UTF-8 bytes/i)).toBeInTheDocument();
  });

  it("preserves a validated return path across the auth switch", () => {
    render(
      <AuthForm
        mode="sign-in"
        action={vi.fn(async (state) => state)}
        returnTo="/jobs/example?tracked=1"
      />,
    );

    expect(document.querySelector('input[name="returnTo"]')).toHaveValue("/jobs/example?tracked=1");
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
      "href",
      "/sign-up?returnTo=%2Fjobs%2Fexample%3Ftracked%3D1",
    );
    expect(screen.getByRole("link", { name: /sign-in help/i })).toHaveAttribute("href", "/seasons");
  });
});

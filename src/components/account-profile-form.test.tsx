import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AccountProfileForm } from "@/components/account-profile-form";
import type { DisplayNameActionState } from "@/lib/auth-action-state";

describe("AccountProfileForm", () => {
  it("shows the current display name and explains where it is public", () => {
    const action = vi.fn(
      async (state: DisplayNameActionState): Promise<DisplayNameActionState> => state,
    );

    render(<AccountProfileForm displayName="Maya Chen" action={action} />);

    expect(screen.getByRole("textbox", { name: "Display name" })).toHaveValue("Maya Chen");
    expect(screen.getByRole("textbox", { name: "Display name" })).toHaveAttribute(
      "autocomplete",
      "name",
    );
    expect(screen.getByText(/public job contributions/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save display name" })).toBeInTheDocument();
  });
});

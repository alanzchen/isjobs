import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AccountSettingsPage, { metadata } from "@/app/dashboard/settings/page";
import { requirePageUser } from "@/lib/auth";
import { getAccountCredentialSummary, listApiTokensForUser } from "@/lib/db/queries";

vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getAccountCredentialSummary: vi.fn(),
  listApiTokensForUser: vi.fn(),
}));
vi.mock("@/components/account-profile-form", async () => {
  const { useState } = await import("react");
  return {
    AccountProfileForm: ({ displayName }: { displayName: string }) => {
      const [mountedDisplayName] = useState(displayName);
      return <div data-testid="profile-form">{mountedDisplayName}</div>;
    },
  };
});
vi.mock("@/components/sign-in-methods-manager", () => ({
  SignInMethodsManager: () => <div data-testid="sign-in-manager" />,
}));
vi.mock("@/components/api-token-manager", () => ({
  ApiTokenManager: () => <div data-testid="api-token-manager" />,
}));

describe("AccountSettingsPage", () => {
  it("consolidates profile, sign-in, and API settings for the signed-in user", async () => {
    vi.mocked(requirePageUser).mockResolvedValue({
      id: "user_1",
      name: "Maya Chen",
      role: "member",
      createdAt: "2026-07-15T12:00:00.000Z",
      updatedAt: "2026-07-15T12:00:00.000Z",
    });
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: true,
      passwordUsername: "maya.chen",
    });
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);

    render(
      await AccountSettingsPage({
        searchParams: Promise.resolve({ saved: "profile" }),
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "Account settings" })).toBeInTheDocument();
    for (const name of ["Profile", "Sign-in methods", "API access"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Chen");
    expect(screen.getByTestId("sign-in-manager")).toBeInTheDocument();
    expect(screen.getByTestId("api-token-manager")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Display name updated.");
    expect(getAccountCredentialSummary).toHaveBeenCalledWith("user_1");
    expect(listApiTokensForUser).toHaveBeenCalledWith("user_1");
  });

  it("exports account-focused metadata", () => {
    expect(metadata.title).toBe("Account settings");
    expect(metadata.description).toMatch(/profile, sign-in methods, and API access/i);
  });

  it("remounts the profile form after the account record changes", async () => {
    vi.mocked(requirePageUser)
      .mockResolvedValueOnce({
        id: "user_1",
        name: "Maya Chen",
        role: "member",
        createdAt: "2026-07-15T12:00:00.000Z",
        updatedAt: "2026-07-15T12:00:00.000Z",
      })
      .mockResolvedValueOnce({
        id: "user_1",
        name: "Maya Rao",
        role: "member",
        createdAt: "2026-07-15T12:00:00.000Z",
        updatedAt: "2026-07-16T12:00:00.000Z",
      });
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: true,
      passwordUsername: "maya.chen",
    });
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);

    const view = render(
      await AccountSettingsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Chen");

    view.rerender(
      await AccountSettingsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Rao");
  });
});

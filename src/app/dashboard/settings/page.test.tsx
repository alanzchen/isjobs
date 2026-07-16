import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/components/api-token-manager", () => ({
  ApiTokenManager: () => <div data-testid="api-token-manager" />,
}));

const user = {
  id: "user_1",
  name: "Maya Chen",
  role: "member" as const,
  createdAt: "2026-07-15T12:00:00.000Z",
  updatedAt: "2026-07-15T12:00:00.000Z",
};

describe("AccountSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePageUser).mockResolvedValue(user);
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: true,
      passwordUsername: "maya.chen",
    });
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);
  });

  it("shows a compact sign-in overview without rendering management forms", async () => {
    render(await AccountSettingsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { level: 1, name: "Account settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Sign-in methods" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "API access" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign-in methods" })).toHaveAttribute(
      "href",
      "#sign-in-methods",
    );
    expect(screen.getByRole("link", { name: "Manage sign-in methods" })).toHaveAttribute(
      "href",
      "/dashboard/settings/sign-in",
    );
    expect(screen.getAllByText("Connected")).toHaveLength(2);
    expect(screen.getByText("Username: maya.chen")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add passkey" })).not.toBeInTheDocument();
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Chen");
    expect(screen.getByTestId("api-token-manager")).toBeInTheDocument();
    expect(requirePageUser).toHaveBeenCalledWith("/dashboard/settings");
    expect(getAccountCredentialSummary).toHaveBeenCalledWith("user_1");
    expect(listApiTokensForUser).toHaveBeenCalledWith("user_1");
  });

  it("shows when neither optional sign-in method is connected", async () => {
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: false,
      passwordUsername: null,
    });

    render(await AccountSettingsPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getAllByText("Not connected")).toHaveLength(2);
    expect(screen.getByText("Password sign-in")).toBeInTheDocument();
    expect(screen.queryByText(/Username:/)).not.toBeInTheDocument();
  });

  it("exports account-focused metadata", () => {
    expect(metadata.title).toBe("Account settings");
    expect(metadata.description).toMatch(/profile, sign-in methods, and API access/i);
  });

  it("remounts the profile form after the account record changes", async () => {
    vi.mocked(requirePageUser)
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce({
        ...user,
        name: "Maya Rao",
        updatedAt: "2026-07-16T12:00:00.000Z",
      });

    const view = render(
      await AccountSettingsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Chen");

    view.rerender(
      await AccountSettingsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Rao");
  });

  it("confirms a profile update", async () => {
    render(
      await AccountSettingsPage({
        searchParams: Promise.resolve({ saved: "profile" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent("Display name updated.");
  });
});

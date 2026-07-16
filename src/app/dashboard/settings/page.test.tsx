import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AccountSettingsPage, { metadata } from "@/app/dashboard/settings/page";
import { requirePageUser } from "@/lib/auth";
import {
  getAccountCredentialSummary,
  listApiTokensForUser,
  listPasskeyCredentialsForUser,
} from "@/lib/db/queries";

vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getAccountCredentialSummary: vi.fn(),
  listApiTokensForUser: vi.fn(),
  listPasskeyCredentialsForUser: vi.fn(),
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
  SignInMethodsManager: ({ passkeys }: { passkeys: Array<{ id: string }> }) => (
    <div data-testid="sign-in-manager">{passkeys.length} passkeys</div>
  ),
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
    vi.mocked(listPasskeyCredentialsForUser).mockResolvedValue([
      {
        id: "credential-personal",
        name: "Personal laptop",
        deviceType: "multiDevice",
        backedUp: true,
        createdAt: "2026-07-14T12:00:00.000Z",
        lastUsedAt: "2026-07-15T12:00:00.000Z",
      },
    ]);
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);

    render(
      await AccountSettingsPage({
        searchParams: Promise.resolve({ added: "passkey" }),
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "Account settings" })).toBeInTheDocument();
    for (const name of ["Profile", "Sign-in methods", "API access"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByTestId("profile-form")).toHaveTextContent("Maya Chen");
    expect(screen.getByTestId("sign-in-manager")).toHaveTextContent("1 passkeys");
    expect(screen.getByTestId("api-token-manager")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Passkey added. Your other browser sessions were signed out; this browser stayed signed in.",
    );
    expect(getAccountCredentialSummary).toHaveBeenCalledWith("user_1");
    expect(listPasskeyCredentialsForUser).toHaveBeenCalledWith("user_1");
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
    vi.mocked(listPasskeyCredentialsForUser).mockResolvedValue([]);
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

  it("confirms a password change and session revocation", async () => {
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
    vi.mocked(listPasskeyCredentialsForUser).mockResolvedValue([]);
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);

    render(
      await AccountSettingsPage({
        searchParams: Promise.resolve({ saved: "password" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Password changed. Your other browser sessions were signed out.",
    );
  });

  it("confirms password addition and replacement-session issuance", async () => {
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
    vi.mocked(listPasskeyCredentialsForUser).mockResolvedValue([]);
    vi.mocked(listApiTokensForUser).mockResolvedValue([]);

    render(
      await AccountSettingsPage({
        searchParams: Promise.resolve({ added: "password" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Username and password added. Your other browser sessions were signed out; this browser stayed signed in.",
    );
  });
});

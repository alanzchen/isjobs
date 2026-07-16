import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SignInMethodsSettingsPage, {
  metadata,
} from "@/app/dashboard/settings/sign-in/page";
import { requirePageUser } from "@/lib/auth";
import {
  getAccountCredentialSummary,
  listPasskeyCredentialsForUser,
} from "@/lib/db/queries";

vi.mock("@/lib/auth", () => ({ requirePageUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  getAccountCredentialSummary: vi.fn(),
  listPasskeyCredentialsForUser: vi.fn(),
}));
vi.mock("@/components/sign-in-methods-manager", () => ({
  SignInMethodsManager: ({
    passkeys,
    passwordUsername,
  }: {
    passkeys: Array<{ id: string }>;
    passwordUsername: string | null;
  }) => (
    <div data-testid="sign-in-manager">
      {passkeys.length} passkeys; {passwordUsername ?? "no password"}
    </div>
  ),
}));

const user = {
  id: "user_1",
  name: "Maya Chen",
  role: "member" as const,
  createdAt: "2026-07-15T12:00:00.000Z",
  updatedAt: "2026-07-15T12:00:00.000Z",
};
const passkeys = [
  {
    id: "credential-personal",
    name: "Personal laptop",
    deviceType: "multiDevice" as const,
    backedUp: true,
    createdAt: "2026-07-14T12:00:00.000Z",
    lastUsedAt: "2026-07-15T12:00:00.000Z",
  },
];

describe("SignInMethodsSettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePageUser).mockResolvedValue(user);
    vi.mocked(getAccountCredentialSummary).mockResolvedValue({
      hasPasskey: true,
      passwordUsername: "maya.chen",
    });
    vi.mocked(listPasskeyCredentialsForUser).mockResolvedValue(passkeys);
  });

  it("renders credential management on its dedicated page", async () => {
    render(
      await SignInMethodsSettingsPage({
        searchParams: Promise.resolve({ added: "passkey" }),
      }),
    );

    expect(screen.getByRole("heading", { level: 1, name: "Sign-in methods" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Account settings" })).toHaveAttribute(
      "href",
      "/dashboard/settings",
    );
    expect(screen.getByTestId("sign-in-manager")).toHaveTextContent(
      "1 passkeys; maya.chen",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Passkey added. Your other browser sessions were signed out; this browser stayed signed in.",
    );
    expect(requirePageUser).toHaveBeenCalledWith("/dashboard/settings/sign-in");
    expect(getAccountCredentialSummary).toHaveBeenCalledWith("user_1");
    expect(listPasskeyCredentialsForUser).toHaveBeenCalledWith("user_1");
  });

  it.each([
    [
      { saved: "password" },
      "Password changed. Your other browser sessions were signed out.",
    ],
    [
      { added: "password" },
      "Username and password added. Your other browser sessions were signed out; this browser stayed signed in.",
    ],
  ])("shows credential success feedback for %j", async (searchParams, message) => {
    render(
      await SignInMethodsSettingsPage({
        searchParams: Promise.resolve(searchParams),
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(message);
  });

  it("exports sign-in-focused metadata", () => {
    expect(metadata.title).toBe("Sign-in methods");
    expect(metadata.description).toMatch(/passkeys and password sign-in/i);
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startRegistration } from "@simplewebauthn/browser";

import { SignInMethodsManager } from "@/components/sign-in-methods-manager";
import type { PasswordAuthActionState } from "@/lib/auth-validation";

vi.mock("@simplewebauthn/browser", () => ({ startRegistration: vi.fn() }));

const passwordAction = vi.fn(
  async (state: PasswordAuthActionState): Promise<PasswordAuthActionState> => state,
);

describe("SignInMethodsManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("offers only the missing passkey for an account that already has a password", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({ message: "Unable to finish test registration" }, { status: 400 }),
      );
    vi.mocked(startRegistration).mockResolvedValue({ id: "credential-id" } as never);
    render(
      <SignInMethodsManager
        hasPasskey={false}
        passwordUsername="maya.chen"
        passwordAction={passwordAction}
      />,
    );

    expect(screen.getByText("maya.chen").parentElement).toHaveTextContent(
      "Username: maya.chen",
    );
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }));

    await waitFor(() => expect(startRegistration).toHaveBeenCalled());
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/add/options",
      expect.objectContaining({ body: "{}" }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/add/verify",
      expect.objectContaining({ body: JSON.stringify({ id: "credential-id" }) }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to finish test registration",
    );
  });

  it("offers password fields without asking for a second display name", () => {
    render(
      <SignInMethodsManager
        hasPasskey
        passwordUsername={null}
        passwordAction={passwordAction}
      />,
    );

    expect(screen.queryByRole("button", { name: "Add passkey" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText(/^Password$/)).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByRole("button", { name: "Add username and password" })).toBeInTheDocument();
  });
});

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

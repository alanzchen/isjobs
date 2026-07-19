import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

import { AuthForm } from "@/components/auth-form";
import type { PasswordAuthActionState } from "@/lib/auth-action-state";

vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

const passwordAction = vi.fn(
  async (state: PasswordAuthActionState): Promise<PasswordAuthActionState> => state,
);

describe("AuthForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("keeps passkey registration first and the password form secondary", () => {
    render(
      <AuthForm
        mode="sign-up"
        passwordAction={passwordAction}
        returnTo="/jobs/example"
      />,
    );

    expect(screen.getByText("Recommended")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toBeRequired();
    expect(screen.getByRole("button", { name: "Create passkey" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use username and password" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Password$/)).not.toBeInTheDocument();
  });

  it("starts passkey registration from the primary button and preserves the return path", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({ message: "Unable to finish test registration" }, { status: 400 }),
      );
    vi.mocked(startRegistration).mockResolvedValue({ id: "credential-id" } as never);
    render(
      <AuthForm
        mode="sign-up"
        passwordAction={passwordAction}
        returnTo="/jobs/example"
      />,
    );

    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "Maya Chen" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create passkey" }));

    await waitFor(() =>
      expect(startRegistration).toHaveBeenCalledWith({
        optionsJSON: { challenge: "challenge" },
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/register/options",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "Maya Chen", returnTo: "/jobs/example" }),
      }),
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/register/verify",
      expect.objectContaining({ body: JSON.stringify({ id: "credential-id" }) }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to finish test registration",
    );
  });

  it("keeps identifier-free passkey sign-in and reports a canceled native prompt", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ options: { challenge: "challenge" } }),
    );
    vi.mocked(startAuthentication).mockRejectedValue(
      new DOMException("The operation was canceled", "NotAllowedError"),
    );
    render(
      <AuthForm
        mode="sign-in"
        passwordAction={passwordAction}
        returnTo="/dashboard/tracker"
      />,
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign in with a passkey" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Passkey sign-in was canceled. You can try again.",
    );
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/passkey/authenticate/options",
      expect.objectContaining({
        body: JSON.stringify({ returnTo: "/dashboard/tracker" }),
      }),
    );
  });

  it("switches sign-up to an accessible username and password form", async () => {
    render(
      <AuthForm
        mode="sign-up"
        passwordAction={passwordAction}
        returnTo="/jobs/example?tracked=1"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Use username and password" }));

    const name = screen.getByLabelText("Display name");
    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText(/^Password$/);
    const confirmation = screen.getByLabelText("Confirm password");
    expect(name).toBeRequired();
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(confirmation).toHaveAttribute("autocomplete", "new-password");
    expect(password).not.toHaveAttribute("minlength");
    expect(password).not.toHaveAttribute("maxlength");
    expect(confirmation).not.toHaveAttribute("minlength");
    expect(confirmation).not.toHaveAttribute("maxlength");
    expect(
      screen.getByText(
        "After signing in, you can change this password and manage up to 10 passkeys. Passkey changes require your current password or an existing passkey and sign out your other browser sessions. IS Jobs cannot recover a locked-out account by email.",
      ),
    ).toBeInTheDocument();
    expect(document.querySelector('input[name="returnTo"]')).toHaveValue(
      "/jobs/example?tracked=1",
    );
    expect(screen.getByRole("button", { name: "Create account with password" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use a passkey instead" })).toBeInTheDocument();
    await waitFor(() => expect(name).toHaveFocus());
  });

  it("switches sign-in to username and current-password autofill", async () => {
    render(
      <AuthForm
        mode="sign-in"
        passwordAction={passwordAction}
        returnTo="/dashboard"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Use username and password" }));

    const username = screen.getByLabelText("Username");
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(
      screen.getByText(
        "You can change your password and manage passkeys from Sign-in methods settings while signed in. Credential changes require fresh verification and sign out your other browser sessions. IS Jobs cannot recover a locked-out account by email.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
    await waitFor(() => expect(username).toHaveFocus());
  });

  it("renders password validation errors without preserving a rejected password", () => {
    const errorState: PasswordAuthActionState = {
      status: "error",
      message: "Check the highlighted fields and try again.",
      fieldErrors: {
        username: "Username must be at least 3 characters",
        password: "Password must be at least 15 characters",
      },
      values: { username: "m" },
    };

    render(
      <AuthForm
        mode="sign-in"
        passwordAction={passwordAction}
        returnTo="/dashboard"
        initialPasswordState={errorState}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Check the highlighted fields");
    expect(screen.getByLabelText("Username")).toHaveValue("m");
    expect(screen.getByLabelText("Username")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("preserves the return path across account and method switches", () => {
    render(
      <AuthForm
        mode="sign-in"
        passwordAction={passwordAction}
        returnTo="/jobs/example?tracked=1"
      />,
    );

    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/sign-up?returnTo=%2Fjobs%2Fexample%3Ftracked%3D1",
    );
  });
});

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

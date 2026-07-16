import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SignInMethodsManager } from "@/components/sign-in-methods-manager";
import type { PasswordAuthActionState } from "@/lib/auth-validation";
import type { PasskeyCredentialSummary } from "@/lib/db/types";

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh, replace: navigation.replace }),
}));
vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

const resetPasswordAction = vi.fn(
  async (state: PasswordAuthActionState): Promise<PasswordAuthActionState> => state,
);

const personalLaptop: PasskeyCredentialSummary = {
  id: "credential-personal",
  name: "Personal laptop",
  deviceType: "multiDevice",
  backedUp: true,
  createdAt: "2026-07-14T12:00:00.000Z",
  lastUsedAt: "2026-07-15T12:00:00.000Z",
};

const securityKey: PasskeyCredentialSummary = {
  id: "credential-security-key",
  name: "Security key",
  deviceType: "singleDevice",
  backedUp: false,
  createdAt: "2026-07-10T12:00:00.000Z",
  lastUsedAt: null,
};

describe("SignInMethodsManager", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("uses the current password to add a named passkey and clears it after the attempt", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "registration-challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({ message: "Unable to finish test registration" }, { status: 400 }),
      );
    vi.mocked(startRegistration).mockResolvedValue({ id: "new-credential" } as never);
    renderManager({ passkeys: [personalLaptop], passwordUsername: "maya.chen" });

    expect(screen.getByRole("heading", { name: "Personal laptop" })).toBeInTheDocument();
    expect(screen.queryByText("Multi-device")).not.toBeInTheDocument();
    expect(screen.queryByText("Backed up")).not.toBeInTheDocument();
    expect(screen.getByText("Created:").parentElement).toHaveTextContent("Jul 14, 2026");
    expect(screen.getByText("Last used:").parentElement).toHaveTextContent("Jul 15, 2026");
    expect(screen.getByText(/current password before adding or revoking/i)).toBeInTheDocument();

    const proofPassword = screen.getByLabelText("Current password for passkey changes");
    const name = screen.getByRole("textbox", { name: "Passkey name" });
    expect(name).not.toHaveAttribute("maxlength");
    fireEvent.change(proofPassword, { target: { value: "current horse battery staple" } });
    fireEvent.change(name, { target: { value: "  Work laptop  " } });
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }));

    await waitFor(() => expect(startRegistration).toHaveBeenCalled());
    expect(startAuthentication).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/add/options",
      expect.objectContaining({
        credentials: "same-origin",
        body: JSON.stringify({
          name: "Work laptop",
          currentPassword: "current horse battery staple",
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/add/verify",
      expect.objectContaining({
        body: JSON.stringify({
          name: "Work laptop",
          response: { id: "new-credential" },
        }),
      }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to finish test registration",
    );
    expect(proofPassword).toHaveValue("");
  });

  it("verifies an existing passkey before passkey-only addition", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "management-challenge" } }))
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "registration-challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({ message: "Unable to finish test registration" }, { status: 400 }),
      );
    vi.mocked(startAuthentication).mockResolvedValue({ id: "management-proof" } as never);
    vi.mocked(startRegistration).mockResolvedValue({ id: "new-credential" } as never);
    renderManager({ passkeys: [personalLaptop], passwordUsername: null });

    expect(screen.queryByLabelText("Current password for passkey changes")).not.toBeInTheDocument();
    expect(screen.getAllByText(/verify with an existing passkey/i)).toHaveLength(2);
    fireEvent.change(screen.getByRole("textbox", { name: "Passkey name" }), {
      target: { value: "Work laptop" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add passkey" }));

    await waitFor(() => expect(startRegistration).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/manage/options",
      expect.objectContaining({ body: "{}", credentials: "same-origin" }),
    );
    expect(startAuthentication).toHaveBeenCalledWith({
      optionsJSON: { challenge: "management-challenge" },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/add/options",
      expect.objectContaining({
        body: JSON.stringify({
          name: "Work laptop",
          response: { id: "management-proof" },
        }),
      }),
    );
  });

  it("confirms password-backed revocation with safe focus and session feedback", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ revoked: true }));
    renderManager({ passkeys: [personalLaptop], passwordUsername: "maya.chen" });

    fireEvent.change(screen.getByLabelText("Current password for passkey changes"), {
      target: { value: "current horse battery staple" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Revoke Personal laptop" }));

    expect(
      screen.getByText("Your username and password will be your only remaining sign-in method."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Confirm revoke Personal laptop" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/passkey/revoke",
        expect.objectContaining({
          method: "POST",
          credentials: "same-origin",
          body: JSON.stringify({
            credentialId: "credential-personal",
            currentPassword: "current horse battery staple",
          }),
        }),
      );
    });
    expect(startAuthentication).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      /other browser sessions were signed out; this browser stays signed in/i,
    );
    expect(screen.getByLabelText("Current password for passkey changes")).toHaveValue("");
    expect(navigation.refresh).toHaveBeenCalledOnce();
  });

  it("verifies an existing passkey before passkey-only revocation", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "management-challenge" } }))
      .mockResolvedValueOnce(jsonResponse({ revoked: true }));
    vi.mocked(startAuthentication).mockResolvedValue({ id: "management-proof" } as never);
    renderManager({ passkeys: [personalLaptop, securityKey], passwordUsername: null });

    fireEvent.click(screen.getByRole("button", { name: "Revoke Personal laptop" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm revoke Personal laptop" }));

    await waitFor(() => expect(startAuthentication).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/manage/options",
      expect.objectContaining({ body: "{}" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/revoke",
      expect.objectContaining({
        body: JSON.stringify({
          credentialId: "credential-personal",
          response: { id: "management-proof" },
        }),
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Revoke Security key" })).toBeDisabled();
    });
    expect(
      screen.getByText("Add another passkey or a password before revoking this one."),
    ).toBeInTheDocument();
  });

  it("disables revocation when a passkey is the account's only sign-in method", () => {
    renderManager({ passkeys: [personalLaptop], passwordUsername: null });

    expect(screen.getByRole("button", { name: "Revoke Personal laptop" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add passkey" })).toBeInTheDocument();
  });

  it("shows Never for an unused passkey and disables addition at the ten-passkey limit", () => {
    const passkeys = Array.from({ length: 10 }, (_, index) => ({
      ...securityKey,
      id: `credential-${index}`,
      name: `Security key ${index + 1}`,
    }));
    renderManager({ passkeys, passwordUsername: null });

    expect(screen.getAllByText("Never")).toHaveLength(10);
    expect(screen.getByRole("textbox", { name: "Passkey name" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Passkey name" })).not.toHaveAttribute(
      "maxlength",
    );
    expect(screen.getByRole("button", { name: "Passkey limit reached" })).toBeDisabled();
    expect(screen.getByText(/connect up to 10 passkeys/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows password-change fields and warns that other browser sessions sign out", () => {
    renderManager({ passkeys: [personalLaptop], passwordUsername: "maya.chen" });

    expect(screen.getByText("maya.chen").parentElement).toHaveTextContent(
      "Username: maya.chen",
    );
    expect(screen.getByLabelText("Current password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByLabelText("Confirm new password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByLabelText("New password")).toHaveAttribute("name", "password");
    expect(screen.getByRole("button", { name: "Change password" })).toBeInTheDocument();
    expect(
      screen.getByText(/Changing your password signs out your other browser sessions/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Username$/)).not.toBeInTheDocument();
  });

  it("verifies an existing passkey before adding a password and redirects with secrets cleared", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "management-challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({
          added: true,
          redirectTo: "/dashboard/settings?added=password#sign-in-methods",
        }),
      );
    vi.mocked(startAuthentication).mockResolvedValue({ id: "management-proof" } as never);
    renderManager({ passkeys: [personalLaptop], passwordUsername: null });

    expect(screen.queryByLabelText("Display name")).not.toBeInTheDocument();
    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText(/^Password$/);
    const confirmation = screen.getByLabelText("Confirm password");
    expect(username).toHaveAttribute("autocomplete", "username");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText(/verify with an existing passkey\. Adding a password/i)).toBeInTheDocument();

    fireEvent.change(username, { target: { value: "maya.chen" } });
    fireEvent.change(password, { target: { value: "correct horse battery staple" } });
    fireEvent.change(confirmation, { target: { value: "correct horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Add username and password" }));

    await waitFor(() => expect(startAuthentication).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/passkey/manage/options",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: "{}",
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/passkey/password/add",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({
          username: "maya.chen",
          password: "correct horse battery staple",
          confirmPassword: "correct horse battery staple",
          response: { id: "management-proof" },
        }),
      }),
    );
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith(
        "/dashboard/settings?added=password#sign-in-methods",
      );
    });
    expect(navigation.refresh).toHaveBeenCalledOnce();
    expect(username).toHaveValue("maya.chen");
    expect(password).toHaveValue("");
    expect(confirmation).toHaveValue("");
  });

  it("shows password-add field errors, disables the form while pending, and clears secrets", async () => {
    let resolveAddition: (response: Response) => void = () => undefined;
    const additionResponse = new Promise<Response>((resolve) => {
      resolveAddition = resolve;
    });
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "management-challenge" } }))
      .mockReturnValueOnce(additionResponse);
    vi.mocked(startAuthentication).mockResolvedValue({ id: "management-proof" } as never);
    renderManager({ passkeys: [personalLaptop], passwordUsername: null });

    const username = screen.getByLabelText("Username");
    const password = screen.getByLabelText(/^Password$/);
    const confirmation = screen.getByLabelText("Confirm password");
    fireEvent.change(username, { target: { value: "maya.chen" } });
    fireEvent.change(password, { target: { value: "correct horse battery staple" } });
    fireEvent.change(confirmation, { target: { value: "different horse battery staple" } });
    fireEvent.click(screen.getByRole("button", { name: "Add username and password" }));

    await waitFor(() => expect(username).toBeDisabled());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(password).toBeDisabled();
    expect(confirmation).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Adding username and password…" }),
    ).toBeDisabled();

    resolveAddition(
      jsonResponse(
        {
          message: "Check the highlighted fields and try again.",
          fieldErrors: { confirmPassword: "Passwords do not match" },
        },
        { status: 400 },
      ),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check the highlighted fields and try again.",
    );
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    expect(confirmation).toHaveAttribute("aria-invalid", "true");
    expect(username).toHaveValue("maya.chen");
    expect(password).toHaveValue("");
    expect(confirmation).toHaveValue("");
    expect(username).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Add username and password" }),
    ).toBeEnabled();
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});

function renderManager({
  passkeys,
  passwordUsername,
}: {
  passkeys: PasskeyCredentialSummary[];
  passwordUsername: string | null;
}) {
  return render(
    <SignInMethodsManager
      passkeys={passkeys}
      passwordUsername={passwordUsername}
      resetPasswordAction={resetPasswordAction}
    />,
  );
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

import { AuthForm } from "@/components/auth-form";

vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

describe("AuthForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("renders passkey-only registration without identifier credentials", () => {
    render(<AuthForm mode="sign-up" returnTo="/jobs/example" />);

    expect(screen.getByLabelText("Name")).toBeRequired();
    expect(screen.getByRole("button", { name: "Create passkey" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it("starts registration from the button and preserves the return path", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ options: { challenge: "challenge" } }))
      .mockResolvedValueOnce(
        jsonResponse({ message: "Unable to finish test registration" }, { status: 400 }),
      );
    vi.mocked(startRegistration).mockResolvedValue({ id: "credential-id" } as never);
    render(<AuthForm mode="sign-up" returnTo="/jobs/example" />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Maya Chen" } });
    fireEvent.click(screen.getByRole("button", { name: "Create passkey" }));

    await waitFor(() => expect(startRegistration).toHaveBeenCalledWith({
      optionsJSON: { challenge: "challenge" },
    }));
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

  it("uses identifier-free sign-in and reports a canceled native prompt", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      jsonResponse({ options: { challenge: "challenge" } }),
    );
    vi.mocked(startAuthentication).mockRejectedValue(
      new DOMException("The operation was canceled", "NotAllowedError"),
    );
    render(<AuthForm mode="sign-in" returnTo="/dashboard/tracker" />);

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
});

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

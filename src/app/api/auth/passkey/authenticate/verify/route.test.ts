import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/authenticate/verify/route";
import { finishPasskeyAuthentication } from "@/lib/passkey-auth";

vi.mock("@/lib/passkey-auth", () => ({
  finishPasskeyAuthentication: vi.fn(),
  PasskeyAuthError: class PasskeyAuthError extends Error {},
}));

describe("passkey authentication verification route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a correlation reference without leaking unexpected errors", async () => {
    vi.mocked(finishPasskeyAuthentication).mockRejectedValue(new Error("database host detail"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/authenticate/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: "credential-id" }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.message).toMatch(/^Unable to sign in\. Reference: [0-9a-f-]+$/);
    expect(body.message).not.toContain("database");
    expect(consoleError).toHaveBeenCalledOnce();
    consoleError.mockRestore();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/register/verify/route";
import { finishPasskeyRegistration, PasskeyAuthError } from "@/lib/passkey-auth";

vi.mock("@/lib/passkey-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/passkey-auth")>();
  return { ...actual, finishPasskeyRegistration: vi.fn() };
});

describe("passkey registration verification route", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns the verified safe redirect", async () => {
    vi.mocked(finishPasskeyRegistration).mockResolvedValue({
      redirectTo: "/jobs/example",
      user: {} as never,
    });
    const response = await POST(request({ id: "credential-id" }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      verified: true,
      redirectTo: "/jobs/example",
    });
  });

  it("preserves a safe expected verification error", async () => {
    vi.mocked(finishPasskeyRegistration).mockRejectedValue(
      new PasskeyAuthError("Unable to create an account with that passkey", 400),
    );
    const response = await POST(request({ id: "credential-id" }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "Unable to create an account with that passkey",
    });
  });
});

function request(body: unknown): Request {
  return new Request("http://localhost/api/auth/passkey/register/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

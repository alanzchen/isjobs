import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/add/verify/route";
import { getCurrentUser } from "@/lib/auth";
import { finishPasskeyAddition } from "@/lib/passkey-auth";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => ({
  finishPasskeyAddition: vi.fn(),
  PasskeyAuthError: class PasskeyAuthError extends Error {},
}));

describe("add passkey verification route", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-15T12:00:00.000Z",
    updatedAt: "2026-07-15T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(finishPasskeyAddition).mockResolvedValue({
      redirectTo: "/dashboard/settings?added=passkey#sign-in-methods",
    });
  });

  it("finishes only for the signed-in user", async () => {
    const response = await POST(request({ name: "Work laptop", response: { id: "credential-id" } }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      verified: true,
      redirectTo: "/dashboard/settings?added=passkey#sign-in-methods",
    });
    expect(finishPasskeyAddition).toHaveBeenCalledWith(
      { id: "credential-id" },
      user,
      "Work laptop",
    );
  });

  it("does not consume a ceremony without an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(
      request({ name: "Work laptop", response: { id: "credential-id" } }),
    );

    expect(response.status).toBe(401);
    expect(finishPasskeyAddition).not.toHaveBeenCalled();
  });

  it("returns a safe 400 for malformed JSON without consuming the ceremony", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/add/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: "The request body must contain valid JSON.",
    });
    expect(finishPasskeyAddition).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
  ])("rejects a %s Origin before consuming the ceremony", async (_label, origin) => {
    const response = await POST(
      request(
        { name: "Work laptop", response: { id: "credential-id" } },
        { origin },
      ),
    );

    expect(response.status).toBe(403);
    expect(finishPasskeyAddition).not.toHaveBeenCalled();
  });

  it("rejects a non-JSON content type before consuming the ceremony", async () => {
    const response = await POST(
      request(
        { name: "Work laptop", response: { id: "credential-id" } },
        { "content-type": "text/plain" },
      ),
    );

    expect(response.status).toBe(415);
    expect(finishPasskeyAddition).not.toHaveBeenCalled();
  });
});

function request(
  body: unknown,
  headers: Record<string, string | undefined> = {},
): Request {
  const normalizedHeaders = Object.fromEntries(
    Object.entries({
      "content-type": "application/json",
      origin: "http://localhost:3000",
      ...headers,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return new Request("http://localhost/api/auth/passkey/add/verify", {
    method: "POST",
    headers: normalizedHeaders,
    body: JSON.stringify(body),
  });
}

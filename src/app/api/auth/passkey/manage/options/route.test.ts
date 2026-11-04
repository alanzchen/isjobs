import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/manage/options/route";
import { getCurrentUser } from "@/lib/auth";
import { beginPasskeyManagementAuthentication } from "@/lib/passkey-auth";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: {} }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => ({
  beginPasskeyManagementAuthentication: vi.fn(),
  PasskeyAuthError: class PasskeyAuthError extends Error {},
}));
vi.mock("@/lib/password-auth", () => ({
  PasswordAuthError: class PasswordAuthError extends Error {},
}));

describe("passkey management options route", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Maya Chen",
    role: "member" as const,
    createdAt: "2026-07-16T12:00:00.000Z",
    updatedAt: "2026-07-16T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(beginPasskeyManagementAuthentication).mockResolvedValue({
      challenge: "challenge",
    } as never);
  });

  it("starts a user-scoped management assertion", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ options: { challenge: "challenge" } });
    expect(beginPasskeyManagementAuthentication).toHaveBeenCalledWith(
      user,
      "203.0.113.10",
    );
  });

  it("requires an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(beginPasskeyManagementAuthentication).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
  ])("rejects a %s Origin", async (_label, origin) => {
    const response = await POST(request({ origin }));

    expect(response.status).toBe(403);
    expect(beginPasskeyManagementAuthentication).not.toHaveBeenCalled();
  });

  it("requires JSON", async () => {
    const response = await POST(request({ "content-type": "text/plain" }));

    expect(response.status).toBe(415);
    expect(beginPasskeyManagementAuthentication).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/manage/options", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    expect(beginPasskeyManagementAuthentication).not.toHaveBeenCalled();
  });
});

function request(headers: Record<string, string | undefined> = {}): Request {
  const normalizedHeaders = Object.fromEntries(
    Object.entries({
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "cf-connecting-ip": "203.0.113.10",
      ...headers,
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return new Request("http://localhost/api/auth/passkey/manage/options", {
    method: "POST",
    headers: normalizedHeaders,
    body: "{}",
  });
}

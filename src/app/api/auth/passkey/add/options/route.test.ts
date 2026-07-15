import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/add/options/route";
import { getCurrentUser } from "@/lib/auth";
import { beginPasskeyAddition } from "@/lib/passkey-auth";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => ({ beginPasskeyAddition: vi.fn() }));

describe("add passkey options route", () => {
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
    vi.mocked(beginPasskeyAddition).mockResolvedValue({ challenge: "challenge" } as never);
  });

  it("binds options to the signed-in user", async () => {
    const response = await POST(request({ "x-forwarded-for": "203.0.113.10" }));

    expect(response.status).toBe(200);
    expect(beginPasskeyAddition).toHaveBeenCalledWith(user, "203.0.113.10");
  });

  it("does not start a ceremony without an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: "Sign in to add a passkey." });
    expect(beginPasskeyAddition).not.toHaveBeenCalled();
  });
});

function request(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/auth/passkey/add/options", {
    method: "POST",
    headers,
  });
}

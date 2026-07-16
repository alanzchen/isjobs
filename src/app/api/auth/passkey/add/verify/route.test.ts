import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/add/verify/route";
import { getCurrentUser } from "@/lib/auth";
import { finishPasskeyAddition } from "@/lib/passkey-auth";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/passkey-auth", () => ({ finishPasskeyAddition: vi.fn() }));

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
    const response = await POST(request({ id: "credential-id" }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      verified: true,
      redirectTo: "/dashboard/settings?added=passkey#sign-in-methods",
    });
    expect(finishPasskeyAddition).toHaveBeenCalledWith({ id: "credential-id" }, user);
  });

  it("does not consume a ceremony without an authenticated account", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(undefined);

    const response = await POST(request({ id: "credential-id" }));

    expect(response.status).toBe(401);
    expect(finishPasskeyAddition).not.toHaveBeenCalled();
  });
});

function request(body: unknown): Request {
  return new Request("http://localhost/api/auth/passkey/add/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

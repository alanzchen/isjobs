import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/register/options/route";
import { beginPasskeyRegistration } from "@/lib/passkey-auth";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: {} }) }));
vi.mock("@/lib/passkey-auth", () => ({ beginPasskeyRegistration: vi.fn() }));

describe("passkey registration options route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(beginPasskeyRegistration).mockResolvedValue({ challenge: "challenge" } as never);
  });

  it("validates input and uses the Cloudflare-supplied client address", async () => {
    const response = await POST(
      request({ name: "  Maya Chen  ", returnTo: "//evil.test" }, {
        "cf-connecting-ip": "203.0.113.10",
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ options: { challenge: "challenge" } });
    expect(beginPasskeyRegistration).toHaveBeenCalledWith(
      { name: "Maya Chen", returnTo: "/dashboard" },
      "203.0.113.10",
    );
  });

  it("rejects an invalid display name before starting WebAuthn", async () => {
    const response = await POST(request({ name: "M" }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ message: "Enter a valid display name." });
    expect(beginPasskeyRegistration).not.toHaveBeenCalled();
  });
});

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/auth/passkey/register/options", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

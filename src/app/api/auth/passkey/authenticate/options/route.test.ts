import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/auth/passkey/authenticate/options/route";
import { beginPasskeyAuthentication } from "@/lib/passkey-auth";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ ctx: {} }) }));
vi.mock("@/lib/passkey-auth", () => ({ beginPasskeyAuthentication: vi.fn() }));

describe("passkey authentication options route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(beginPasskeyAuthentication).mockResolvedValue({ challenge: "challenge" } as never);
  });

  it("starts identifier-free authentication with a safe return path", async () => {
    const response = await POST(
      new Request("http://localhost/api/auth/passkey/authenticate/options", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.11" },
        body: JSON.stringify({ returnTo: "/dashboard/tracker" }),
      }),
    );

    expect(response.status).toBe(200);
    expect(beginPasskeyAuthentication).toHaveBeenCalledWith(
      "/dashboard/tracker",
      "203.0.113.11",
    );
  });
});

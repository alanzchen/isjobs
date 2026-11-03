import { getCloudflareContext } from "@opennextjs/cloudflare";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clientAddressFromHeaders } from "@/lib/client-address";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: vi.fn() }));

describe("trusted client address parsing", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "");
    vi.mocked(getCloudflareContext).mockReturnValue({ ctx: {} } as never);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the public client address supplied by Cloudflare", () => {
    const headers = makeHeaders({ "cf-connecting-ip": "203.0.113.10" });

    expect(clientAddressFromHeaders(headers)).toBe("203.0.113.10");
  });

  it("accepts a trimmed IPv6 address", () => {
    const headers = makeHeaders({ "cf-connecting-ip": " 2001:db8::10 " });

    expect(clientAddressFromHeaders(headers)).toBe("2001:db8::10");
  });

  it("rejects malformed Cloudflare addresses", () => {
    for (const address of ["invalid", "203.0.113.10, 198.51.100.10", ""]) {
      expect(clientAddressFromHeaders(makeHeaders({ "cf-connecting-ip": address }))).toBe("unknown");
    }
  });

  it("rejects forwarded chains and alternate headers into a shared unknown bucket", () => {
    expect(
      clientAddressFromHeaders(
        makeHeaders({
          "x-forwarded-for": "198.51.100.99, 203.0.113.10",
          "x-real-ip": "203.0.113.20",
        }),
      ),
    ).toBe("unknown");
    expect(clientAddressFromHeaders(makeHeaders({ "x-real-ip": "203.0.113.20" }))).toBe(
      "unknown",
    );
    expect(clientAddressFromHeaders(makeHeaders({}))).toBe("unknown");
  });

  it("uses only Vercel's trusted address on the rollback host", () => {
    vi.mocked(getCloudflareContext).mockImplementation(() => { throw new Error("No CF context"); });
    vi.stubEnv("VERCEL", "1");
    expect(clientAddressFromHeaders(makeHeaders({
      "x-vercel-forwarded-for": "203.0.113.12",
      "cf-connecting-ip": "198.51.100.99",
      "x-forwarded-for": "198.51.100.98",
    }))).toBe("203.0.113.12");
    expect(clientAddressFromHeaders(makeHeaders({ "x-vercel-forwarded-for": "2001:db8::12" }))).toBe("2001:db8::12");
    for (const address of ["invalid", "203.0.113.12, 198.51.100.99", ""]) {
      expect(clientAddressFromHeaders(makeHeaders({
        "x-vercel-forwarded-for": address,
        "cf-connecting-ip": "198.51.100.99",
      }))).toBe("unknown");
    }
  });

  it("prioritizes the active CF context over a stale build-time Vercel flag", () => {
    vi.stubEnv("VERCEL", "1");
    expect(clientAddressFromHeaders(makeHeaders({
      "cf-connecting-ip": "203.0.113.10",
      "x-vercel-forwarded-for": "198.51.100.99",
    }))).toBe("203.0.113.10");
    expect(clientAddressFromHeaders(makeHeaders({ "x-vercel-forwarded-for": "198.51.100.99" }))).toBe("unknown");
  });

  it("does not trust proxy headers on an unidentified host or local development server", () => {
    vi.mocked(getCloudflareContext).mockImplementation(() => { throw new Error("No CF context"); });
    expect(clientAddressFromHeaders(makeHeaders({
      "cf-connecting-ip": "203.0.113.10",
      "x-vercel-forwarded-for": "203.0.113.12",
      "x-forwarded-for": "198.51.100.99",
    }))).toBe("unknown");
  });
});

function makeHeaders(values: Record<string, string>): { get(name: string): string | null } {
  return {
    get(name) {
      return values[name.toLowerCase()] ?? null;
    },
  };
}

import { describe, expect, it } from "vitest";

import { clientAddressFromHeaders } from "@/lib/client-address";

describe("trusted client address parsing", () => {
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
});

function makeHeaders(values: Record<string, string>): { get(name: string): string | null } {
  return {
    get(name) {
      return values[name.toLowerCase()] ?? null;
    },
  };
}

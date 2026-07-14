import { afterEach, describe, expect, it, vi } from "vitest";

import { getPasskeyConfig } from "@/lib/passkey-config";

describe("passkey configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses localhost defaults outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("WEBAUTHN_RP_NAME", "");
    vi.stubEnv("WEBAUTHN_RP_ID", "");
    vi.stubEnv("WEBAUTHN_ORIGIN", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

    expect(getPasskeyConfig()).toEqual({
      rpName: "IS Jobs",
      rpID: "localhost",
      origin: "http://localhost:3000",
    });
  });

  it("fails closed when production configuration is incomplete", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("WEBAUTHN_RP_NAME", "IS Jobs");
    vi.stubEnv("WEBAUTHN_RP_ID", "");
    vi.stubEnv("WEBAUTHN_ORIGIN", "https://jobs.example.edu");

    expect(() => getPasskeyConfig()).toThrow("Passkey configuration is incomplete");
  });

  it("requires HTTPS and an origin within the relying-party domain", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("WEBAUTHN_RP_NAME", "IS Jobs");
    vi.stubEnv("WEBAUTHN_RP_ID", "example.edu");
    vi.stubEnv("WEBAUTHN_ORIGIN", "http://jobs.example.edu");
    expect(() => getPasskeyConfig()).toThrow("Passkey production origin must use HTTPS");

    vi.stubEnv("WEBAUTHN_ORIGIN", "https://jobs.example.com");
    expect(() => getPasskeyConfig()).toThrow("Passkey origin must match the relying-party ID");
  });
});

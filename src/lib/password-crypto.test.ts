import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/lib/password-crypto";

describe("password hashing", () => {
  it("round-trips a password without storing it in the encoded value", async () => {
    const password = "correct horse battery staple";
    const encoded = await hashPassword(password);

    expect(encoded).toMatch(/^scrypt:v1:32768:8:3:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(encoded).not.toContain(password);
    await expect(verifyPassword(password, encoded)).resolves.toBe(true);
    await expect(verifyPassword("incorrect horse battery staple", encoded)).resolves.toBe(false);
  });

  it("uses a fresh salt for each password", async () => {
    const first = await hashPassword("correct horse battery staple");
    const second = await hashPassword("correct horse battery staple");

    expect(first).not.toBe(second);
  });

  it("normalizes canonically equivalent Unicode passwords", async () => {
    const decomposed = `${"e\u0301".repeat(8)} passphrase`;
    const composed = decomposed.normalize("NFC");
    const encoded = await hashPassword(decomposed);

    await expect(verifyPassword(composed, encoded)).resolves.toBe(true);
  });

  it("rejects malformed or attacker-selected parameters without deriving a key", async () => {
    await expect(verifyPassword("candidate password", "not-a-password-hash")).resolves.toBe(false);
    await expect(
      verifyPassword(
        "candidate password",
        "scrypt:v1:1073741824:8:3:AAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      ),
    ).resolves.toBe(false);
  });
});

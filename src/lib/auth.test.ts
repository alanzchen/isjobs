import { compare, hash } from "bcryptjs";
import { cookies } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerWithPassword, signInWithPassword } from "@/lib/auth";
import { createUser, findUserByEmail } from "@/lib/db/queries";

vi.mock("bcryptjs", () => ({
  compare: vi.fn(),
  hash: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => ({
  createSession: vi.fn(),
  createUser: vi.fn(),
  deleteSession: vi.fn(),
  findUserByEmail: vi.fn(),
  findUserBySessionTokenHash: vi.fn(),
  userHasSeasonModeratorGrant: vi.fn(),
}));

describe("password authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(cookies).mockResolvedValue({
      set: vi.fn(),
    } as never);
  });

  it("performs a dummy bcrypt comparison for unknown accounts", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(undefined);
    vi.mocked(compare).mockResolvedValue(false as never);

    await expect(signInWithPassword("missing@example.com", "candidate-password")).rejects.toThrow(
      "Invalid email or password",
    );

    expect(compare).toHaveBeenCalledOnce();
    expect(compare).toHaveBeenCalledWith(
      "candidate-password",
      expect.stringMatching(/^\$2[aby]\$12\$/),
    );
  });

  it("normalizes registration data before persistence", async () => {
    vi.mocked(findUserByEmail).mockResolvedValue(undefined);
    vi.mocked(hash).mockResolvedValue("password-hash" as never);
    vi.mocked(createUser).mockResolvedValue({
      id: "user_1",
      name: "Maya Chen",
      email: "maya@example.com",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });

    await expect(
      registerWithPassword({
        name: " Maya Chen ",
        email: " MAYA@EXAMPLE.COM ",
        password: "correct-password",
      }),
    ).resolves.toMatchObject({ email: "maya@example.com" });

    expect(createUser).toHaveBeenCalledWith({
      name: "Maya Chen",
      email: "maya@example.com",
      passwordHash: "password-hash",
    });
  });
});

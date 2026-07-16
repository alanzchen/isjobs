import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { issueSession, requireAdmin, requirePageAdmin, requirePageUser } from "@/lib/auth";
import { createSession, findUserBySessionTokenHash } from "@/lib/db/queries";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn((destination: string) => {
    throw new Error(`NEXT_REDIRECT:${destination}`);
  }),
}));
vi.mock("@/lib/db/queries", () => ({
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  findUserBySessionTokenHash: vi.fn(),
  userHasSeasonModeratorGrant: vi.fn(),
}));

describe("session authentication", () => {
  const cookieStore = { get: vi.fn(), set: vi.fn(), delete: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    cookieStore.get.mockReturnValue(undefined);
    vi.mocked(cookies).mockResolvedValue(cookieStore as never);
    vi.mocked(createSession).mockResolvedValue(true);
  });

  it("issues an opaque 30-day session without storing the cookie token", async () => {
    await expect(issueSession("user_1", 4)).resolves.toBe(true);

    const token = cookieStore.set.mock.calls[0][1];
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(createSession).toHaveBeenCalledWith({
      userId: "user_1",
      tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      expiresAt: expect.any(Date),
      expectedAuthGeneration: 4,
    });
    expect(vi.mocked(createSession).mock.calls[0][0].tokenHash).not.toBe(token);
    expect(cookieStore.set).toHaveBeenCalledWith(
      "isjobs_session",
      token,
      expect.objectContaining({ httpOnly: true, sameSite: "lax", maxAge: 2_592_000 }),
    );
  });

  it("does not set a cookie when the account generation changed", async () => {
    vi.mocked(createSession).mockResolvedValue(false);

    await expect(issueSession("user_1", 3)).resolves.toBe(false);

    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_1", expectedAuthGeneration: 3 }),
    );
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("redirects signed-out page requests to a validated return path", async () => {
    await expect(requirePageUser("/dashboard/tracker")).rejects.toThrow(
      "NEXT_REDIRECT:/sign-in?returnTo=%2Fdashboard%2Ftracker",
    );
    expect(redirect).toHaveBeenCalledWith(
      "/sign-in?returnTo=%2Fdashboard%2Ftracker",
    );
  });

  it("allows only admins through account-management guards", async () => {
    cookieStore.get.mockReturnValue({ value: "session-token" });
    vi.mocked(findUserBySessionTokenHash).mockResolvedValue({
      id: "user_1",
      name: "Community Moderator",
      role: "moderator",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });

    await expect(requireAdmin()).rejects.toThrow(
      "You do not have permission to manage user accounts",
    );
    await requirePageAdmin();
    expect(notFound).toHaveBeenCalledOnce();

    vi.mocked(findUserBySessionTokenHash).mockResolvedValue({
      id: "admin_1",
      name: "Administrator",
      role: "admin",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    await expect(requireAdmin()).resolves.toMatchObject({ role: "admin" });
  });
});

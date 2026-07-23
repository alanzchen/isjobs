import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getModerationJobById: vi.fn(),
  listSeasons: vi.fn(),
  listUniversityOptions: vi.fn(),
  requirePageModerator: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("@/lib/auth", () => ({
  requirePageModerator: mocks.requirePageModerator,
}));
vi.mock("@/lib/db/queries", () => ({
  getModerationJobById: mocks.getModerationJobById,
  listSeasons: mocks.listSeasons,
  listUniversityOptions: mocks.listUniversityOptions,
}));
vi.mock("@/components/moderation-job-edit-form", () => ({
  ModerationJobEditForm: () => null,
}));

import ModerationJobEditPage from "@/app/moderation/jobs/[id]/edit/page";

const jobId = "550e8400-e29b-41d4-a716-446655440000";

describe("ModerationJobEditPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePageModerator.mockResolvedValue({
      id: "550e8400-e29b-41d4-a716-446655440010",
      name: "Moderator",
      role: "moderator",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });
    mocks.listSeasons.mockResolvedValue([]);
    mocks.listUniversityOptions.mockResolvedValue([]);
  });

  it("loads the authorized job before starting reference-data reads", async () => {
    const jobRequest = deferred<{ status: string }>();
    mocks.getModerationJobById.mockReturnValue(jobRequest.promise);

    const page = ModerationJobEditPage({
      params: Promise.resolve({ id: jobId }),
    });

    await vi.waitFor(() => {
      expect(mocks.getModerationJobById).toHaveBeenCalledOnce();
    });
    expect(mocks.listSeasons).not.toHaveBeenCalled();
    expect(mocks.listUniversityOptions).not.toHaveBeenCalled();

    jobRequest.resolve({ status: "published" });
    await page;

    expect(mocks.listSeasons).toHaveBeenCalledOnce();
    expect(mocks.listUniversityOptions).toHaveBeenCalledOnce();
  });

  it("does not load reference data when the job is unavailable", async () => {
    mocks.getModerationJobById.mockResolvedValue(undefined);

    await expect(
      ModerationJobEditPage({
        params: Promise.resolve({ id: jobId }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mocks.listSeasons).not.toHaveBeenCalled();
    expect(mocks.listUniversityOptions).not.toHaveBeenCalled();
  });
});

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

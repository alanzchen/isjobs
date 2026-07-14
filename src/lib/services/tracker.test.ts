import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({
  deleteApplicationForUser: vi.fn(),
  ensureApplicationForPublicJob: vi.fn(),
  getApplicationForUser: vi.fn(),
  insertApplication: vi.fn(),
  insertApplicationEventForUser: vi.fn(),
  listApplicationEvents: vi.fn(),
  listApplicationsForUser: vi.fn(),
  updateApplicationForUser: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => queries);

import { createTrackerApplication } from "@/lib/services/tracker";

const actor = {
  id: "550e8400-e29b-41d4-a716-446655440001",
  name: "Tracker User",
  role: "member" as const,
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};
const jobId = "550e8400-e29b-41d4-a716-446655440002";

describe("tracker service creation boundaries", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects mixed public-job and external-opportunity fields before querying", async () => {
    await expect(
      createTrackerApplication(actor, { jobId, externalTitle: "Private title" }),
    ).rejects.toMatchObject({ status: 422, code: "validation_error" });
    expect(queries.ensureApplicationForPublicJob).not.toHaveBeenCalled();
  });

  it("returns a conflict instead of disclosing an existing private tracker record", async () => {
    queries.ensureApplicationForPublicJob.mockRejectedValueOnce(
      new Error("Application already tracked"),
    );

    await expect(createTrackerApplication(actor, { jobId })).rejects.toMatchObject({
      status: 409,
      code: "already_tracked",
    });
    expect(queries.ensureApplicationForPublicJob).toHaveBeenCalledWith(
      expect.objectContaining({ jobId, userId: actor.id }),
      { rejectExisting: true },
    );
    expect(queries.getApplicationForUser).not.toHaveBeenCalled();
  });
});

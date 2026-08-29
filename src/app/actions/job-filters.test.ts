import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveJobFilterAction } from "@/app/actions/job-filters";
import { requireUser } from "@/lib/auth";
import { insertSavedJobFilter } from "@/lib/db/queries";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  deleteSavedJobFilter: vi.fn(),
  insertSavedJobFilter: vi.fn(),
}));

describe("saveJobFilterAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireUser).mockResolvedValue({
      id: "user_1",
      name: "Synthetic User",
      role: "member",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("preserves transient sorting without storing it in the saved filter", async () => {
    const formData = new FormData();
    formData.set("basePath", "/seasons/2026");
    formData.set("q", "systems");
    formData.append("region", "Europe");
    formData.append("tenureTrack", "tenure_track");
    formData.set("sort", "posted");
    formData.set("direction", "asc");
    formData.set("name", "European systems jobs");

    await saveJobFilterAction(formData);

    expect(insertSavedJobFilter).toHaveBeenCalledWith({
      userId: "user_1",
      name: "European systems jobs",
      q: "systems",
      types: [],
      regions: ["Europe"],
      tenureTracks: ["tenure_track"],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2026");
    expect(redirect).toHaveBeenCalledWith(
      "/seasons/2026?q=systems&region=Europe&tenureTrack=tenure_track&sort=posted&direction=asc",
    );
  });

  it("redirects with transient show-past state without storing it in the saved filter", async () => {
    const formData = new FormData();
    formData.set("basePath", "/seasons/2026");
    formData.set("q", "systems");
    formData.append("region", "Europe");
    formData.set("sort", "deadline");
    formData.set("direction", "asc");
    formData.set("showPastDeadlines", "true");
    formData.set("name", "European systems jobs");

    await saveJobFilterAction(formData);

    expect(insertSavedJobFilter).toHaveBeenCalledWith({
      userId: "user_1",
      name: "European systems jobs",
      q: "systems",
      types: [],
      regions: ["Europe"],
      tenureTracks: [],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2026");
    expect(redirect).toHaveBeenCalledWith(
      "/seasons/2026?q=systems&region=Europe&sort=deadline&direction=asc&showPastDeadlines=true",
    );
  });
});

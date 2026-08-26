import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/jobs/route";
import * as queries from "@/lib/db/queries";
import type { SeasonRecord } from "@/lib/db/types";

const season: SeasonRecord = {
  id: "season_2026",
  slug: "2026",
  name: "2026 Job Market",
  startsOn: "2026-06-01",
  endsOn: "2027-05-31",
  description: "",
  archiveNote: "",
  maintainers: [],
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

vi.mock("@/lib/db/queries", () => ({
  getCurrentSeason: vi.fn(async () => season),
  listPublishedJobs: vi.fn(async () => []),
}));

describe("GET /api/jobs", () => {
  beforeEach(() => {
    vi.mocked(queries.getCurrentSeason).mockResolvedValue(season);
    vi.mocked(queries.listPublishedJobs).mockResolvedValue([]);
    vi.clearAllMocks();
  });

  it("reuses the resolved season when loading its published jobs", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe("public-jobs,public-seasons");
    expect(await response.json()).toMatchObject({ count: 0, jobs: [] });
    expect(queries.getCurrentSeason).toHaveBeenCalledTimes(1);
    expect(queries.listPublishedJobs).toHaveBeenCalledWith({ seasonSlug: "2026" });
  });
});

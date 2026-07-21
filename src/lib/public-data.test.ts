import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SeasonRecord } from "@/lib/db/types";
import { privateJobsDefaultSort, publicJobsDefaultSort } from "@/lib/job-sort";

const mocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  connection: vi.fn(async () => undefined),
  getPublishedJobBySlug: vi.fn(),
  hasDatabaseUrl: vi.fn(() => true),
  listCurrentSeasonPublishedJobs: vi.fn(),
  listPublishedJobsPageForSeason: vi.fn(),
  listSeasonModeratorNames: vi.fn(),
  listSeasons: vi.fn(),
  listUniversityOptions: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: mocks.cacheLife,
  cacheTag: mocks.cacheTag,
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));

vi.mock("@/lib/db/client", () => ({ hasDatabaseUrl: mocks.hasDatabaseUrl }));

vi.mock("@/lib/db/queries", () => ({
  getPublishedJobBySlug: mocks.getPublishedJobBySlug,
  listCurrentSeasonPublishedJobs: mocks.listCurrentSeasonPublishedJobs,
  listPublishedJobsPageForSeason: mocks.listPublishedJobsPageForSeason,
  listSeasonModeratorNames: mocks.listSeasonModeratorNames,
  listSeasons: mocks.listSeasons,
  listUniversityOptions: mocks.listUniversityOptions,
}));

const seasons: SeasonRecord[] = [
  {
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
  },
];

describe("public data cache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasDatabaseUrl.mockReturnValue(true);
    mocks.listSeasons.mockResolvedValue(seasons);
    mocks.listCurrentSeasonPublishedJobs.mockResolvedValue([]);
    mocks.listPublishedJobsPageForSeason.mockResolvedValue({ jobs: [], totalCount: 0 });
    mocks.listSeasonModeratorNames.mockResolvedValue([]);
    mocks.listUniversityOptions.mockResolvedValue([]);
  });

  it("registers bounded public cache entries with stable invalidation tags", async () => {
    const {
      listPublicHomepageJobs,
      listPublicSeasons,
      publicJobsCacheTag,
      publicSeasonsCacheTag,
    } = await import("@/lib/public-data");

    await listPublicSeasons();
    await listPublicHomepageJobs();

    expect(mocks.cacheLife).toHaveBeenCalledWith({
      stale: 300,
      revalidate: 300,
      expire: 3600,
    });
    expect(mocks.cacheLife).toHaveBeenCalledWith({
      stale: 60,
      revalidate: 60,
      expire: 300,
    });
    expect(mocks.cacheTag).toHaveBeenCalledWith(publicSeasonsCacheTag);
    expect(mocks.cacheTag).toHaveBeenCalledWith(publicJobsCacheTag);
    expect(mocks.listCurrentSeasonPublishedJobs).toHaveBeenCalledWith({
      limit: 8,
      sort: privateJobsDefaultSort,
    });
  });

  it("defers public database work when the build has no database URL", async () => {
    const { deferPublicDataToRequestWhenDatabaseUnavailable } = await import("@/lib/public-data");
    mocks.hasDatabaseUrl.mockReturnValue(false);

    await deferPublicDataToRequestWhenDatabaseUnavailable();

    expect(mocks.connection).toHaveBeenCalledOnce();
  });

  it("derives the current season from the cached season collection", async () => {
    const { getPublicCurrentSeason } = await import("@/lib/public-data");

    await expect(getPublicCurrentSeason(new Date("2026-07-15T12:00:00.000Z"))).resolves.toEqual(
      seasons[0],
    );
    expect(mocks.listSeasons).toHaveBeenCalledTimes(1);
  });

  it("caches moderator credits against both job activity and season reference changes", async () => {
    const {
      listPublicSeasonModeratorNames,
      publicJobsCacheTag,
      publicSeasonsCacheTag,
    } = await import("@/lib/public-data");
    mocks.listSeasonModeratorNames.mockResolvedValue(["Maya Chen"]);

    await expect(listPublicSeasonModeratorNames("2026")).resolves.toEqual(["Maya Chen"]);

    expect(mocks.cacheLife).toHaveBeenCalledWith({ stale: 60, revalidate: 60, expire: 300 });
    expect(mocks.cacheTag).toHaveBeenCalledWith(publicJobsCacheTag);
    expect(mocks.cacheTag).toHaveBeenCalledWith(publicSeasonsCacheTag);
    expect(mocks.listSeasonModeratorNames).toHaveBeenCalledWith("2026");
  });

  it("caches only the common unfiltered first jobs page", async () => {
    const { listPublicJobsPageForSeason } = await import("@/lib/public-data");

    await listPublicJobsPageForSeason(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: [] },
      publicJobsDefaultSort,
      1,
    );
    await listPublicJobsPageForSeason(
      "2026",
      { q: "systems", types: [], regions: [], tenureTracks: [] },
      publicJobsDefaultSort,
      1,
    );

    expect(mocks.listPublishedJobsPageForSeason).toHaveBeenNthCalledWith(
      1,
      "2026",
      { sort: publicJobsDefaultSort },
      1,
    );
    expect(mocks.listPublishedJobsPageForSeason).toHaveBeenNthCalledWith(
      2,
      "2026",
      {
        q: "systems",
        types: [],
        regions: [],
        tenureTracks: [],
        sort: publicJobsDefaultSort,
      },
      1,
    );
  });

  it("bypasses the cached first page for a nondefault sort", async () => {
    const { listPublicJobsPageForSeason } = await import("@/lib/public-data");
    const sort = { key: "posted", direction: "desc" } as const;

    await listPublicJobsPageForSeason(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: [] },
      sort,
      1,
    );

    expect(mocks.listPublishedJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: [], sort },
      1,
    );
  });
});

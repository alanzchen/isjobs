import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SeasonRecord } from "@/lib/db/types";
import {
  privateJobsDefaultSort,
  publicJobsDefaultSort,
  seasonJobsDefaultSort,
} from "@/lib/job-sort";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(async () => undefined),
  getPublishedJobBySlug: vi.fn(),
  hasDatabaseUrl: vi.fn(() => true),
  listPublishedJobs: vi.fn(),
  listPublishedJobsPageForSeason: vi.fn(),
  listSeasonModeratorNames: vi.fn(),
  listSeasons: vi.fn(),
  listUniversityOptions: vi.fn(),
  unstableCache: vi.fn(
    (...args: [
      callback: unknown,
      keyParts?: string[],
      options?: { revalidate?: number | false; tags?: string[] },
    ]) => args[0],
  ),
}));

vi.mock("next/cache", () => ({
  unstable_cache: mocks.unstableCache,
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));

vi.mock("@/lib/db/client", () => ({ hasDatabaseUrl: mocks.hasDatabaseUrl }));

vi.mock("@/lib/db/queries", () => ({
  getPublishedJobBySlug: mocks.getPublishedJobBySlug,
  listPublishedJobs: mocks.listPublishedJobs,
  listPublishedJobsPageForSeason: mocks.listPublishedJobsPageForSeason,
  listSeasonModeratorNames: mocks.listSeasonModeratorNames,
  listSeasons: mocks.listSeasons,
  listUniversityOptions: mocks.listUniversityOptions,
  maximumPublicJobLimit: 1000,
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
    vi.resetModules();
    vi.clearAllMocks();
    mocks.hasDatabaseUrl.mockReturnValue(true);
    mocks.listSeasons.mockResolvedValue(seasons);
    mocks.listPublishedJobs.mockResolvedValue([]);
    mocks.getPublishedJobBySlug.mockResolvedValue(undefined);
    mocks.listPublishedJobsPageForSeason.mockResolvedValue({ jobs: [], totalCount: 0 });
    mocks.listSeasonModeratorNames.mockResolvedValue([]);
    mocks.listUniversityOptions.mockResolvedValue([]);
  });

  it("registers public cache entries with stable revalidation and invalidation tags", async () => {
    const {
      publicJobsCacheTag,
      publicSeasonsCacheTag,
      publicUniversitiesCacheTag,
      getPublicPublishedJobBySlug,
    } = await import("@/lib/public-data");
    const { publicJobCacheTag } = await import("@/lib/public-cache-tags");

    await getPublicPublishedJobBySlug("example-job");

    expect(mocks.unstableCache).toHaveBeenCalledTimes(7);
    expect(mocks.unstableCache.mock.calls.map(([, keyParts, options]) => ({
      keyParts,
      options,
    }))).toEqual(expect.arrayContaining([
      {
        keyParts: ["public-seasons"],
        options: { revalidate: 300, tags: [publicSeasonsCacheTag] },
      },
      {
        keyParts: ["public-season-moderator-names"],
        options: {
          revalidate: 300,
          tags: [publicJobsCacheTag, publicSeasonsCacheTag],
        },
      },
      {
        keyParts: [
          "public-homepage-jobs",
          privateJobsDefaultSort.key,
          privateJobsDefaultSort.direction,
        ],
        options: { revalidate: 300, tags: [publicJobsCacheTag] },
      },
      {
        keyParts: ["public-sitemap-jobs"],
        options: { revalidate: 300, tags: [publicJobsCacheTag] },
      },
      {
        keyParts: ["public-published-job-by-slug", "example-job"],
        options: { revalidate: 300, tags: [publicJobCacheTag("example-job")] },
      },
      {
        keyParts: ["public-university-options"],
        options: { revalidate: 300, tags: [publicUniversitiesCacheTag] },
      },
      {
        keyParts: [
          "public-default-published-jobs-page",
          seasonJobsDefaultSort.key,
          seasonJobsDefaultSort.direction,
        ],
        options: { revalidate: 300, tags: [publicJobsCacheTag] },
      },
    ]));
  });

  it("loads homepage jobs for the already-resolved season", async () => {
    const { listPublicHomepageJobs } = await import("@/lib/public-data");

    await listPublicHomepageJobs("2026");

    expect(mocks.listPublishedJobs).toHaveBeenCalledWith({
      limit: 8,
      seasonSlug: "2026",
      sort: privateJobsDefaultSort,
    });
    expect(mocks.listSeasons).not.toHaveBeenCalled();
  });

  it("loads the maximum public job set for sitemap generation", async () => {
    const { listPublicSitemapJobs } = await import("@/lib/public-data");

    await listPublicSitemapJobs();

    expect(mocks.listPublishedJobs).toHaveBeenCalledWith({ limit: 1000 });
  });

  it("defers public database work when the build has no database URL", async () => {
    const { deferPublicDataToRequestWhenDatabaseUnavailable } = await import("@/lib/public-data");
    mocks.hasDatabaseUrl.mockReturnValue(false);

    await deferPublicDataToRequestWhenDatabaseUnavailable();

    expect(mocks.connection).toHaveBeenCalledOnce();
  });

  it("derives the current season from one loaded season collection", async () => {
    const { listPublicSeasons, resolvePublicCurrentSeason } = await import("@/lib/public-data");
    const loadedSeasons = await listPublicSeasons();

    expect(
      resolvePublicCurrentSeason(loadedSeasons, new Date("2026-07-15T12:00:00.000Z")),
    ).toEqual(seasons[0]);
    expect(mocks.listSeasons).toHaveBeenCalledTimes(1);
  });

  it("retains the current-season loader for consumers that do not already have seasons", async () => {
    const { getPublicCurrentSeason } = await import("@/lib/public-data");

    await expect(
      getPublicCurrentSeason(new Date("2026-07-15T12:00:00.000Z")),
    ).resolves.toEqual(seasons[0]);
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

    expect(mocks.unstableCache.mock.calls).toContainEqual([
      expect.any(Function),
      ["public-season-moderator-names"],
      {
        revalidate: 300,
        tags: [publicJobsCacheTag, publicSeasonsCacheTag],
      },
    ]);
    expect(mocks.listSeasonModeratorNames).toHaveBeenCalledWith("2026");
  });

  it("isolates each job detail cache entry by key and tag", async () => {
    const { getPublicPublishedJobBySlug } = await import("@/lib/public-data");
    const { publicJobCacheTag } = await import("@/lib/public-cache-tags");

    await getPublicPublishedJobBySlug("first-job");
    await getPublicPublishedJobBySlug("second-job");

    expect(mocks.unstableCache.mock.calls).toContainEqual([
      expect.any(Function),
      ["public-published-job-by-slug", "first-job"],
      { revalidate: 300, tags: [publicJobCacheTag("first-job")] },
    ]);
    expect(mocks.unstableCache.mock.calls).toContainEqual([
      expect.any(Function),
      ["public-published-job-by-slug", "second-job"],
      { revalidate: 300, tags: [publicJobCacheTag("second-job")] },
    ]);
    expect(mocks.getPublishedJobBySlug).toHaveBeenNthCalledWith(1, "first-job");
    expect(mocks.getPublishedJobBySlug).toHaveBeenNthCalledWith(2, "second-job");
  });

  it("caches only the common unfiltered first jobs page", async () => {
    const { listPublicJobsPageForSeason } = await import("@/lib/public-data");

    await listPublicJobsPageForSeason(
      "2026",
      { q: "", types: [], regions: [], tenureTracks: [] },
      seasonJobsDefaultSort,
      1,
    );
    await listPublicJobsPageForSeason(
      "2026",
      { q: "systems", types: [], regions: [], tenureTracks: [] },
      seasonJobsDefaultSort,
      1,
    );

    expect(mocks.listPublishedJobsPageForSeason).toHaveBeenNthCalledWith(
      1,
      "2026",
      { sort: seasonJobsDefaultSort },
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
        sort: seasonJobsDefaultSort,
      },
      1,
    );
  });

  it("bypasses the cached first page for deadline sorting and its active cutoff", async () => {
    const { listPublicJobsPageForSeason } = await import("@/lib/public-data");

    await listPublicJobsPageForSeason(
      "2026",
      {
        q: "",
        types: [],
        regions: [],
        tenureTracks: [],
        excludePastDeadlines: true,
      },
      publicJobsDefaultSort,
      1,
    );

    expect(mocks.listPublishedJobsPageForSeason).toHaveBeenCalledWith(
      "2026",
      {
        q: "",
        types: [],
        regions: [],
        tenureTracks: [],
        excludePastDeadlines: true,
        sort: publicJobsDefaultSort,
      },
      1,
    );
  });
});

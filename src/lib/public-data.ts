import { unstable_cache } from "next/cache";
import { connection } from "next/server";

import {
  getPublishedJobBySlug,
  listPublishedJobs,
  listPublishedJobsPageForSeason,
  listSeasonModeratorNames,
  listSeasons,
  listUniversityOptions,
  maximumPublicJobLimit,
  type JobFilters,
  type PublishedJobsPage,
} from "@/lib/db/queries";
import { hasDatabaseUrl } from "@/lib/db/client";
import type { SeasonRecord } from "@/lib/db/types";
import {
  jobSortEquals,
  privateJobsDefaultSort,
  seasonJobsDefaultSort,
  type JobSort,
} from "@/lib/job-sort";
import {
  publicJobCacheTag,
  publicJobsCacheTag,
  publicSeasonsCacheTag,
  publicUniversitiesCacheTag,
} from "@/lib/public-cache-tags";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";
import { resolveCurrentSeason } from "@/lib/seasons";
import type { UniversityOption } from "@/lib/universities";

export {
  publicJobCacheTag,
  publicJobsCacheTag,
  publicSeasonsCacheTag,
  publicUniversitiesCacheTag,
} from "@/lib/public-cache-tags";

const publicJobsCacheRevalidate = 300;
const publicReferenceCacheRevalidate = 300;

const loadPublicSeasons = unstable_cache(
  () => listSeasons(),
  ["public-seasons"],
  {
    revalidate: publicReferenceCacheRevalidate,
    tags: [publicSeasonsCacheTag],
  },
);

const loadPublicSeasonModeratorNames = unstable_cache(
  (slug: string) => listSeasonModeratorNames(slug),
  ["public-season-moderator-names"],
  {
    revalidate: publicJobsCacheRevalidate,
    tags: [publicJobsCacheTag, publicSeasonsCacheTag],
  },
);

const loadPublicHomepageJobs = unstable_cache(
  (seasonSlug?: string) =>
    listPublishedJobs({
      limit: 8,
      seasonSlug,
      sort: privateJobsDefaultSort,
    }),
  [
    "public-homepage-jobs",
    privateJobsDefaultSort.key,
    privateJobsDefaultSort.direction,
  ],
  {
    revalidate: publicJobsCacheRevalidate,
    tags: [publicJobsCacheTag],
  },
);

const loadPublicSitemapJobs = unstable_cache(
  () => listPublishedJobs({ limit: maximumPublicJobLimit }),
  ["public-sitemap-jobs"],
  {
    revalidate: publicReferenceCacheRevalidate,
    tags: [publicJobsCacheTag],
  },
);

const loadPublicUniversityOptions = unstable_cache(
  () => listUniversityOptions(),
  ["public-university-options"],
  {
    revalidate: publicReferenceCacheRevalidate,
    tags: [publicUniversitiesCacheTag],
  },
);

const loadDefaultPublishedJobsPage = unstable_cache(
  (seasonSlug: string) =>
    listPublishedJobsPageForSeason(
      seasonSlug,
      { sort: seasonJobsDefaultSort },
      1,
    ),
  [
    "public-default-published-jobs-page",
    seasonJobsDefaultSort.key,
    seasonJobsDefaultSort.direction,
  ],
  {
    revalidate: publicJobsCacheRevalidate,
    tags: [publicJobsCacheTag],
  },
);

export async function deferPublicDataToRequestWhenDatabaseUnavailable(): Promise<void> {
  if (!hasDatabaseUrl()) {
    await connection();
  }
}

export async function listPublicSeasons(): Promise<SeasonRecord[]> {
  return loadPublicSeasons();
}

export async function getPublicCurrentSeason(
  date?: Date,
): Promise<SeasonRecord | undefined> {
  return resolvePublicCurrentSeason(await listPublicSeasons(), date);
}

export function resolvePublicCurrentSeason(
  seasons: SeasonRecord[],
  date = new Date(),
): SeasonRecord | undefined {
  return resolveCurrentSeason(seasons, date);
}

export async function getPublicSeasonBySlug(
  slug: string,
): Promise<SeasonRecord | undefined> {
  return (await listPublicSeasons()).find((season) => season.slug === slug);
}

export async function listPublicSeasonModeratorNames(slug: string): Promise<string[]> {
  return loadPublicSeasonModeratorNames(slug);
}

export async function listPublicHomepageJobs(
  seasonSlug?: string,
): Promise<PublicJobRecord[]> {
  return loadPublicHomepageJobs(seasonSlug);
}

export async function listPublicSitemapJobs(): Promise<PublicJobRecord[]> {
  return loadPublicSitemapJobs();
}

export async function getPublicPublishedJobBySlug(
  slug: string,
): Promise<PublicJobDetailRecord | undefined> {
  return unstable_cache(
    () => getPublishedJobBySlug(slug),
    ["public-published-job-by-slug", slug],
    {
      revalidate: publicJobsCacheRevalidate,
      tags: [publicJobCacheTag(slug)],
    },
  )();
}

export async function listPublicUniversityOptions(): Promise<UniversityOption[]> {
  return loadPublicUniversityOptions();
}

export async function listPublicJobsPageForSeason(
  seasonSlug: string,
  filters: Omit<JobFilters, "seasonSlug" | "limit" | "sort">,
  sort: JobSort,
  page: number,
): Promise<PublishedJobsPage> {
  if (
    page === 1 &&
    !hasActivePublicJobFilters(filters) &&
    jobSortEquals(sort, seasonJobsDefaultSort)
  ) {
    return loadDefaultPublishedJobsPage(seasonSlug);
  }
  return listPublishedJobsPageForSeason(seasonSlug, { ...filters, sort }, page);
}

function hasActivePublicJobFilters(
  filters: Omit<JobFilters, "seasonSlug" | "limit" | "sort">,
): boolean {
  return Boolean(
    filters.q?.trim() ||
      filters.types?.length ||
      filters.regions?.length ||
      filters.tenureTracks?.length ||
      filters.excludePastDeadlines ||
      filters.offset,
  );
}

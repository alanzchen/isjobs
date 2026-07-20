import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";

import {
  getPublishedJobBySlug,
  listCurrentSeasonPublishedJobs,
  listPublishedJobsPageForSeason,
  listSeasonModeratorNames,
  listSeasons,
  listUniversityOptions,
  type JobFilters,
  type PublishedJobsPage,
} from "@/lib/db/queries";
import { hasDatabaseUrl } from "@/lib/db/client";
import type { SeasonRecord } from "@/lib/db/types";
import {
  jobSortEquals,
  privateJobsDefaultSort,
  publicJobsDefaultSort,
  type JobSort,
} from "@/lib/job-sort";
import {
  publicJobsCacheTag,
  publicSeasonsCacheTag,
  publicUniversitiesCacheTag,
} from "@/lib/public-cache-tags";
import type { PublicJobDetailRecord, PublicJobRecord } from "@/lib/public-records";
import { resolveCurrentSeason } from "@/lib/seasons";
import type { UniversityOption } from "@/lib/universities";

export {
  publicJobsCacheTag,
  publicSeasonsCacheTag,
  publicUniversitiesCacheTag,
} from "@/lib/public-cache-tags";

const publicJobsCacheLife = { stale: 60, revalidate: 60, expire: 300 };
const publicReferenceCacheLife = { stale: 300, revalidate: 300, expire: 3600 };

export async function deferPublicDataToRequestWhenDatabaseUnavailable(): Promise<void> {
  if (!hasDatabaseUrl()) {
    await connection();
  }
}

export async function listPublicSeasons(): Promise<SeasonRecord[]> {
  "use cache";
  cacheLife(publicReferenceCacheLife);
  cacheTag(publicSeasonsCacheTag);
  return listSeasons();
}

export async function getPublicCurrentSeason(
  date?: Date,
): Promise<SeasonRecord | undefined> {
  "use cache";
  cacheLife(publicReferenceCacheLife);
  cacheTag(publicSeasonsCacheTag);
  return resolveCurrentSeason(await listPublicSeasons(), date ?? new Date());
}

export async function getPublicSeasonBySlug(
  slug: string,
): Promise<SeasonRecord | undefined> {
  "use cache";
  cacheLife(publicReferenceCacheLife);
  cacheTag(publicSeasonsCacheTag);
  return (await listSeasons()).find((season) => season.slug === slug);
}

export async function listPublicSeasonModeratorNames(slug: string): Promise<string[]> {
  "use cache";
  cacheLife(publicJobsCacheLife);
  cacheTag(publicJobsCacheTag);
  cacheTag(publicSeasonsCacheTag);
  return listSeasonModeratorNames(slug);
}

export async function listPublicHomepageJobs(): Promise<PublicJobRecord[]> {
  "use cache";
  cacheLife(publicJobsCacheLife);
  cacheTag(publicJobsCacheTag);
  return listCurrentSeasonPublishedJobs({ limit: 8, sort: privateJobsDefaultSort });
}

export async function getPublicPublishedJobBySlug(
  slug: string,
): Promise<PublicJobDetailRecord | undefined> {
  "use cache";
  cacheLife(publicJobsCacheLife);
  cacheTag(publicJobsCacheTag);
  return getPublishedJobBySlug(slug);
}

export async function listPublicUniversityOptions(): Promise<UniversityOption[]> {
  "use cache";
  cacheLife(publicReferenceCacheLife);
  cacheTag(publicUniversitiesCacheTag);
  return listUniversityOptions();
}

async function loadDefaultPublishedJobsPage(
  seasonSlug: string,
): Promise<PublishedJobsPage> {
  "use cache";
  cacheLife(publicJobsCacheLife);
  cacheTag(publicJobsCacheTag);
  return listPublishedJobsPageForSeason(
    seasonSlug,
    { sort: publicJobsDefaultSort },
    1,
  );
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
    jobSortEquals(sort, publicJobsDefaultSort)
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
      filters.offset,
  );
}

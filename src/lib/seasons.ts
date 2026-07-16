import type { SeasonRecord } from "@/lib/db/types";

const migrationBackfillArchiveNote = "Backfilled from existing job rows during the season schema migration.";

export const seasonSlugPattern = /^\d{4}$/;

export function isSeasonSlug(value: string): boolean {
  return seasonSlugPattern.test(value);
}

export function formatSeasonLabel(slug: string): string {
  if (!isSeasonSlug(slug)) {
    throw new Error("Season slug must be exactly four digits");
  }
  const endingYear = String((Number(slug) + 1) % 100).padStart(2, "0");
  return `${slug}-${endingYear}`;
}

export function formatSeasonName(slug: string): string {
  return `${formatSeasonLabel(slug)} Job Market`;
}

export type SeasonDateRange = {
  startsOn: string;
  endsOn: string;
};

export function getSeasonStartYear(date = new Date()): number {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return month < 5 ? year - 1 : year;
}

export function getSeasonDateRange(startYear: number): SeasonDateRange {
  return {
    startsOn: `${startYear}-06-01`,
    endsOn: `${startYear + 1}-05-31`,
  };
}

export function resolveCurrentSeason(
  seasons: SeasonRecord[],
  date = new Date(),
): SeasonRecord | undefined {
  if (seasons.length === 0) {
    return undefined;
  }

  const dateKey = toDateKey(date);
  const byStoredRange = [...seasons]
    .sort(compareSeasonsDescending)
    .find((season) => season.startsOn <= dateKey && dateKey <= season.endsOn);
  if (byStoredRange) {
    return byStoredRange;
  }

  const defaultSlug = String(getSeasonStartYear(date));
  const byDefaultBoundary = seasons.find((season) => season.slug === defaultSlug);
  if (byDefaultBoundary) {
    return byDefaultBoundary;
  }

  return [...seasons].sort(compareSeasonsDescending)[0];
}

export function buildJobsRedirectPath(seasons: SeasonRecord[], date = new Date()): string {
  const season = resolveCurrentSeason(seasons, date);
  return season ? `/seasons/${season.slug}` : "/seasons";
}

export function getPublicSeasonArchiveNote(season: Pick<SeasonRecord, "archiveNote">): string {
  return season.archiveNote === migrationBackfillArchiveNote ? "" : season.archiveNote;
}

export function compareSeasonsDescending(a: SeasonRecord, b: SeasonRecord): number {
  const byStart = b.startsOn.localeCompare(a.startsOn);
  return byStart === 0 ? b.slug.localeCompare(a.slug) : byStart;
}

function toDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

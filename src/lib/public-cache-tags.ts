export const publicJobsCacheTag = "public-jobs";
export const publicSeasonsCacheTag = "public-seasons";
export const publicUniversitiesCacheTag = "public-universities";

export function publicJobCacheTag(slug: string): string {
  return `public-job:${slug}`;
}

export function publicJobCacheTags(
  slugs: readonly (string | undefined)[] = [],
): string[] {
  return [
    publicJobsCacheTag,
    ...new Set(slugs.filter((slug): slug is string => Boolean(slug)).map(publicJobCacheTag)),
  ];
}

import { revalidatePath, updateTag } from "next/cache";

import { publicJobCacheTags } from "@/lib/public-cache-tags";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

export async function invalidatePublicJobViews({
  slug,
  seasonSlugs = [],
}: {
  slug?: string;
  seasonSlugs?: string[];
} = {}): Promise<void> {
  const cacheTags = publicJobCacheTags([slug]);
  for (const cacheTag of cacheTags) {
    updateTag(cacheTag);
  }
  await Promise.all(cacheTags.map((cacheTag) => invalidateVercelCdnTag(cacheTag)));
  revalidatePath("/");
  revalidatePath("/jobs");
  if (slug) revalidatePath(`/jobs/${slug}`);
  for (const seasonSlug of new Set(seasonSlugs.filter(Boolean))) {
    revalidatePath(`/seasons/${seasonSlug}`);
  }
}

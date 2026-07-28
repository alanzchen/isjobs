import { revalidatePath, updateTag } from "next/cache";

import { publicJobsCacheTag } from "@/lib/public-cache-tags";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

export async function invalidatePublicJobViews({
  slug,
  seasonSlugs = [],
}: {
  slug?: string;
  seasonSlugs?: string[];
} = {}): Promise<void> {
  updateTag(publicJobsCacheTag);
  await invalidateVercelCdnTag(publicJobsCacheTag);
  revalidatePath("/");
  revalidatePath("/jobs");
  if (slug) revalidatePath(`/jobs/${slug}`);
  for (const seasonSlug of new Set(seasonSlugs.filter(Boolean))) {
    revalidatePath(`/seasons/${seasonSlug}`);
  }
}

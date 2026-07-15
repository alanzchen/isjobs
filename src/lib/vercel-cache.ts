import { invalidateByTag } from "@vercel/functions";

/**
 * Marks tagged Vercel CDN responses stale after a successful mutation.
 *
 * Next's cache-tag APIs and Vercel's response-cache tags are separate cache
 * layers. Keep this best-effort so a cache-control-plane failure cannot turn a
 * committed database mutation into an apparent failure that clients retry.
 */
export async function invalidateVercelCdnTag(tag: string): Promise<void> {
  if (process.env.VERCEL !== "1") return;

  try {
    await invalidateByTag(tag);
  } catch (error) {
    console.error("Unable to invalidate the Vercel CDN cache tag", { tag, error });
  }
}

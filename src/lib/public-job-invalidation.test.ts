import { revalidatePath, updateTag } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { publicJobCacheTag, publicJobsCacheTag } from "@/lib/public-cache-tags";
import { invalidatePublicJobViews } from "@/lib/public-job-invalidation";
import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/vercel-cache", () => ({
  invalidateVercelCdnTag: vi.fn(async () => undefined),
}));

describe("public job invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invalidates the collection and affected detail caches", async () => {
    await invalidatePublicJobViews({
      slug: "example-job",
      seasonSlugs: ["2026", "2026", ""],
    });

    const detailTag = publicJobCacheTag("example-job");
    expect(updateTag).toHaveBeenCalledTimes(2);
    expect(updateTag).toHaveBeenNthCalledWith(1, publicJobsCacheTag);
    expect(updateTag).toHaveBeenNthCalledWith(2, detailTag);
    expect(invalidateVercelCdnTag).toHaveBeenCalledTimes(2);
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith(publicJobsCacheTag);
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith(detailTag);
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(revalidatePath).toHaveBeenCalledWith("/jobs");
    expect(revalidatePath).toHaveBeenCalledWith("/jobs/example-job");
    expect(revalidatePath).toHaveBeenCalledWith("/seasons/2026");
  });

  it("invalidates only the collection when no slug is known", async () => {
    await invalidatePublicJobViews();

    expect(updateTag).toHaveBeenCalledOnce();
    expect(updateTag).toHaveBeenCalledWith(publicJobsCacheTag);
    expect(invalidateVercelCdnTag).toHaveBeenCalledOnce();
    expect(invalidateVercelCdnTag).toHaveBeenCalledWith(publicJobsCacheTag);
    expect(revalidatePath).not.toHaveBeenCalledWith(expect.stringMatching(/^\/jobs\//));
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invalidateByTag: vi.fn() }));

vi.mock("@vercel/functions", () => ({ invalidateByTag: mocks.invalidateByTag }));

import { invalidateVercelCdnTag } from "@/lib/vercel-cache";

describe("invalidateVercelCdnTag", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("does not contact Vercel outside a Vercel runtime", async () => {
    vi.stubEnv("VERCEL", "");

    await invalidateVercelCdnTag("public-jobs");

    expect(mocks.invalidateByTag).not.toHaveBeenCalled();
  });

  it("invalidates the matching CDN tag on Vercel", async () => {
    vi.stubEnv("VERCEL", "1");

    await invalidateVercelCdnTag("public-jobs");

    expect(mocks.invalidateByTag).toHaveBeenCalledWith("public-jobs");
  });

  it("keeps a completed mutation successful when invalidation fails", async () => {
    vi.stubEnv("VERCEL", "1");
    mocks.invalidateByTag.mockRejectedValueOnce(new Error("control plane unavailable"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(invalidateVercelCdnTag("public-jobs")).resolves.toBeUndefined();

    expect(consoleError).toHaveBeenCalledOnce();
  });
});

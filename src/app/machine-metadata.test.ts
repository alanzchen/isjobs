import { beforeEach, describe, expect, it, vi } from "vitest";

const publicData = vi.hoisted(() => ({
  jobs: [
    {
      slug: "synthetic-information-systems-job",
      updatedAt: "2026-08-20T12:00:00.000Z",
    },
  ],
  seasons: [
    {
      slug: "2026",
      updatedAt: "2026-08-19T12:00:00.000Z",
    },
  ],
  universities: [
    {
      slug: "synthetic-university",
      updatedAt: "2026-08-21T12:00:00.000Z",
    },
  ],
}));

vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://isjobs.test" }));
vi.mock("@/lib/public-data", () => ({
  listPublicSeasons: vi.fn(async () => publicData.seasons),
  listPublicSitemapJobs: vi.fn(async () => publicData.jobs),
  listPublicSitemapUniversities: vi.fn(async () => publicData.universities),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  listPublicSeasons,
  listPublicSitemapJobs,
  listPublicSitemapUniversities,
} from "@/lib/public-data";

describe("crawler metadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("publishes an XML sitemap source with canonical pages and last-modified dates", async () => {
    const entries = await sitemap();

    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ url: "https://isjobs.test/", lastModified: expect.any(Date) }),
      expect.objectContaining({ url: "https://isjobs.test/developers", lastModified: expect.any(Date) }),
      expect.objectContaining({ url: "https://isjobs.test/about", lastModified: expect.any(Date) }),
      expect.objectContaining({ url: "https://isjobs.test/contact", lastModified: expect.any(Date) }),
      expect.objectContaining({ url: "https://isjobs.test/privacy", lastModified: expect.any(Date) }),
      expect.objectContaining({ url: "https://isjobs.test/universities", lastModified: expect.any(Date) }),
      expect.objectContaining({
        url: "https://isjobs.test/seasons/2026",
        lastModified: new Date("2026-08-19T12:00:00.000Z"),
      }),
      expect.objectContaining({
        url: "https://isjobs.test/jobs/synthetic-information-systems-job",
        lastModified: new Date("2026-08-20T12:00:00.000Z"),
      }),
      expect.objectContaining({
        url: "https://isjobs.test/universities/synthetic-university",
        lastModified: new Date("2026-08-21T12:00:00.000Z"),
      }),
    ]));
    expect(listPublicSeasons).toHaveBeenCalledOnce();
    expect(listPublicSitemapJobs).toHaveBeenCalledOnce();
    expect(listPublicSitemapUniversities).toHaveBeenCalledOnce();
  });

  it("points robots at the sitemap while keeping public machine routes crawlable", () => {
    const document = robots();

    expect(document.sitemap).toBe("https://isjobs.test/sitemap.xml");
    expect(document.host).toBe("https://isjobs.test");
    expect(document.rules).toMatchObject({ allow: "/" });
    expect(JSON.stringify(document.rules)).not.toContain("/api/");
    expect(JSON.stringify(document.rules)).not.toContain("/developers");
  });
});

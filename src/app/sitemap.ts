import type { MetadataRoute } from "next";

import { getAppUrl } from "@/lib/app-url";
import {
  listPublicSeasons,
  listPublicSitemapJobs,
  listPublicSitemapUniversities,
} from "@/lib/public-data";

export const dynamic = "force-dynamic";

const contentLastModified = new Date("2026-08-29T00:00:00.000Z");

const staticPages = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/jobs", changeFrequency: "daily", priority: 0.9 },
  { path: "/universities", changeFrequency: "weekly", priority: 0.8 },
  { path: "/seasons", changeFrequency: "weekly", priority: 0.8 },
  { path: "/jobs/new", changeFrequency: "monthly", priority: 0.6 },
  { path: "/docs", changeFrequency: "monthly", priority: 0.7 },
  { path: "/developers", changeFrequency: "monthly", priority: 0.8 },
  { path: "/about", changeFrequency: "monthly", priority: 0.5 },
  { path: "/contact", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.5 },
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getAppUrl();
  const [seasons, jobs, universities] = await Promise.all([
    listPublicSeasons(),
    listPublicSitemapJobs(),
    listPublicSitemapUniversities(),
  ]);

  return [
    ...staticPages.map((page) => ({
      url: `${origin}${page.path}`,
      lastModified: contentLastModified,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    })),
    ...seasons.map((season) => ({
      url: `${origin}/seasons/${encodeURIComponent(season.slug)}`,
      lastModified: new Date(season.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...jobs.map((job) => ({
      url: `${origin}/jobs/${encodeURIComponent(job.slug)}`,
      lastModified: new Date(job.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...universities.map((university) => ({
      url: `${origin}/universities/${encodeURIComponent(university.slug)}`,
      lastModified: new Date(university.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}

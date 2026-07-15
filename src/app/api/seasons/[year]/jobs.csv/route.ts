import { publicCacheHeaders } from "@/lib/api-request";
import {
  getSeasonBySlug,
  listPublishedJobsForSeason,
  maximumPublicJobLimit,
} from "@/lib/db/queries";
import { buildJobsCsv } from "@/lib/job-records";
import { publicJobsCacheTag, publicSeasonsCacheTag } from "@/lib/public-cache-tags";

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const season = await getSeasonBySlug(year);
  if (!season) {
    return new Response("Season not found\n", { status: 404 });
  }

  const jobs = await listPublishedJobsForSeason(season.slug, { limit: maximumPublicJobLimit });
  const headers = publicCacheHeaders([publicJobsCacheTag, publicSeasonsCacheTag]);
  headers.set("content-type", "text/csv; charset=utf-8");
  headers.set("content-disposition", `attachment; filename=isjobs-${season.slug}.csv`);
  return new Response(buildJobsCsv(jobs), {
    headers,
  });
}

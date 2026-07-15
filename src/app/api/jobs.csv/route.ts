import { publicCacheHeaders } from "@/lib/api-request";
import { listCurrentSeasonPublishedJobs } from "@/lib/db/queries";
import { buildJobsCsv } from "@/lib/job-records";
import { publicJobsCacheTag, publicSeasonsCacheTag } from "@/lib/public-cache-tags";

export async function GET() {
  const jobs = await listCurrentSeasonPublishedJobs();
  const headers = publicCacheHeaders([publicJobsCacheTag, publicSeasonsCacheTag]);
  headers.set("content-type", "text/csv; charset=utf-8");
  headers.set("content-disposition", "attachment; filename=isjobs.csv");
  return new Response(buildJobsCsv(jobs), {
    headers,
  });
}

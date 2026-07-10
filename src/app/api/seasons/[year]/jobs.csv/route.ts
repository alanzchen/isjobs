import { getSeasonBySlug, listPublishedJobsForSeason } from "@/lib/db/queries";
import { buildJobsCsv } from "@/lib/job-records";
import { toPublicJobRecord } from "@/lib/public-records";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const season = await getSeasonBySlug(year);
  if (!season) {
    return new Response("Season not found\n", { status: 404 });
  }

  const jobs = await listPublishedJobsForSeason(season.slug);
  return new Response(buildJobsCsv(jobs.map(toPublicJobRecord)), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename=isjobs-${season.slug}.csv`,
    },
  });
}

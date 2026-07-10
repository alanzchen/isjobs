import { listCurrentSeasonPublishedJobs } from "@/lib/db/queries";
import { buildJobsCsv } from "@/lib/job-records";

export const dynamic = "force-dynamic";

export async function GET() {
  const jobs = await listCurrentSeasonPublishedJobs();
  return new Response(buildJobsCsv(jobs), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=isjobs.csv",
    },
  });
}

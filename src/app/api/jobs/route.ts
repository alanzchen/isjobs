import { NextResponse } from "next/server";

import { getCurrentSeason, listPublishedJobs } from "@/lib/db/queries";
import { toPublicSeasonRecord } from "@/lib/public-records";

export const dynamic = "force-dynamic";

export async function GET() {
  const season = await getCurrentSeason();
  const jobs = await listPublishedJobs({ seasonSlug: season?.slug });
  return NextResponse.json({
    season: season ? toPublicSeasonRecord(season) : null,
    jobs,
    count: jobs.length,
  });
}

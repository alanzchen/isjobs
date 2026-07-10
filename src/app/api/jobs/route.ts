import { NextResponse } from "next/server";

import { getCurrentSeason, listCurrentSeasonPublishedJobs } from "@/lib/db/queries";
import { toPublicSeasonRecord } from "@/lib/public-records";

export const dynamic = "force-dynamic";

export async function GET() {
  const [season, jobs] = await Promise.all([
    getCurrentSeason(),
    listCurrentSeasonPublishedJobs(),
  ]);
  return NextResponse.json({
    season: season ? toPublicSeasonRecord(season) : null,
    jobs,
    count: jobs.length,
  });
}

import { NextResponse } from "next/server";

import { getCurrentSeason, listCurrentSeasonPublishedJobs } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  const [season, jobs] = await Promise.all([
    getCurrentSeason(),
    listCurrentSeasonPublishedJobs(),
  ]);
  return NextResponse.json({ season, jobs, count: jobs.length });
}

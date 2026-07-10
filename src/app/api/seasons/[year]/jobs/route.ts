import { NextResponse } from "next/server";

import { getSeasonBySlug, listPublishedJobsForSeason } from "@/lib/db/queries";
import { toPublicJobRecord, toPublicSeasonRecord } from "@/lib/public-records";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const season = await getSeasonBySlug(year);
  if (!season) {
    return NextResponse.json({ error: "Season not found" }, { status: 404 });
  }

  const jobs = await listPublishedJobsForSeason(season.slug);
  return NextResponse.json({
    season: toPublicSeasonRecord(season),
    jobs: jobs.map(toPublicJobRecord),
    count: jobs.length,
  });
}

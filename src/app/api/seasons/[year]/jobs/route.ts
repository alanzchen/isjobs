import { NextResponse } from "next/server";

import { publicCacheHeaders } from "@/lib/api-request";
import {
  getSeasonBySlug,
  listPublishedJobsForSeason,
  maximumPublicJobLimit,
} from "@/lib/db/queries";
import { publicJobsCacheTag, publicSeasonsCacheTag } from "@/lib/public-cache-tags";
import { toPublicSeasonRecord } from "@/lib/public-records";

export async function GET(_request: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const season = await getSeasonBySlug(year);
  if (!season) {
    return NextResponse.json({ error: "Season not found" }, { status: 404 });
  }

  const jobs = await listPublishedJobsForSeason(season.slug, { limit: maximumPublicJobLimit });
  return NextResponse.json(
    {
      season: toPublicSeasonRecord(season),
      jobs,
      count: jobs.length,
    },
    { headers: publicCacheHeaders([publicJobsCacheTag, publicSeasonsCacheTag]) },
  );
}

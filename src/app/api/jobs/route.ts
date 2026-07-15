import { NextResponse } from "next/server";

import { publicCacheHeaders } from "@/lib/api-request";
import { getCurrentSeason, listPublishedJobs } from "@/lib/db/queries";
import { publicJobsCacheTag, publicSeasonsCacheTag } from "@/lib/public-cache-tags";
import { toPublicSeasonRecord } from "@/lib/public-records";

export async function GET() {
  const season = await getCurrentSeason();
  const jobs = await listPublishedJobs({ seasonSlug: season?.slug });
  return NextResponse.json(
    {
      season: season ? toPublicSeasonRecord(season) : null,
      jobs,
      count: jobs.length,
    },
    { headers: publicCacheHeaders([publicJobsCacheTag, publicSeasonsCacheTag]) },
  );
}

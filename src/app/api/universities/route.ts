import { NextResponse } from "next/server";

import { publicCacheHeaders } from "@/lib/api-request";
import { listUniversityOptions } from "@/lib/db/queries";
import { publicUniversitiesCacheTag } from "@/lib/public-cache-tags";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const universities = await listUniversityOptions(searchParams.get("q") ?? "");
  return NextResponse.json(
    { universities },
    { headers: publicCacheHeaders([publicUniversitiesCacheTag]) },
  );
}

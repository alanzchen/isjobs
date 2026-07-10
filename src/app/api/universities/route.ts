import { NextResponse } from "next/server";

import { listUniversityOptions } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const universities = await listUniversityOptions(searchParams.get("q") ?? "");
  return NextResponse.json({ universities });
}

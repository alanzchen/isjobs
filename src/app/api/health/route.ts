import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import {
  executeQueryWithDeadline,
  getSql,
  hasDatabaseUrl,
} from "@/lib/db/client";

export async function GET() {
  if (!hasDatabaseUrl()) {
    return healthResponse({ status: "unavailable" }, 503);
  }

  try {
    const sql = getSql();
    await executeQueryWithDeadline("health.readiness", sql`select 1 as ready`);
    return healthResponse({ status: "ok" }, 200);
  } catch (error) {
    const reference = randomUUID();
    console.error("Database readiness check failed", { reference, error });
    return healthResponse({ status: "unavailable", reference }, 503);
  }
}

function healthResponse(
  body: { status: "ok" | "unavailable"; reference?: string },
  status: number,
) {
  return NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

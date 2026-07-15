import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { buildJobsRedirectPath } from "@/lib/seasons";
import type { SearchParamValue } from "@/lib/job-filter-utils";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicSeasons,
} from "@/lib/public-data";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}): Promise<Metadata> {
  return redirectToCurrentJobs(searchParams);
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  // Explicitly defer the request-dependent redirect during prerendering.
  await connection();
  return redirectToCurrentJobs(searchParams);
}

async function redirectToCurrentJobs(
  searchParams: Promise<Record<string, SearchParamValue>>,
): Promise<never> {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  const [params, seasons] = await Promise.all([searchParams, listPublicSeasons()]);
  const target = buildJobsRedirectPath(seasons);
  const query = toQueryString(params);
  return redirect(query ? `${target}?${query}` : target);
}

function toQueryString(params: Record<string, SearchParamValue>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        query.append(key, item);
      }
    } else if (value) {
      query.set(key, value);
    }
  }
  return query.toString();
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listSeasons } from "@/lib/db/queries";
import { buildJobsRedirectPath } from "@/lib/seasons";
import type { SearchParamValue } from "@/lib/job-filter-utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Jobs",
  description: "Browse current Information Systems job openings.",
};

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const [seasons, params] = await Promise.all([listSeasons(), searchParams]);
  const target = buildJobsRedirectPath(seasons);
  const query = toQueryString(params);
  redirect(query ? `${target}?${query}` : target);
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

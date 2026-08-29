"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import { deleteSavedJobFilter, insertSavedJobFilter } from "@/lib/db/queries";
import { buildJobFilterHref, normalizeJobFilters, safeJobBasePath } from "@/lib/job-filter-utils";
import { normalizeJobSort, seasonJobsDefaultSort } from "@/lib/job-sort";

export async function saveJobFilterAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const basePath = safeJobBasePath(String(formData.get("basePath") ?? ""));
  const filters = normalizeJobFilters({
    q: String(formData.get("q") ?? ""),
    type: formData.getAll("type").map(String),
    region: formData.getAll("region").map(String),
    tenureTrack: formData.getAll("tenureTrack").map(String),
    showPastDeadlines: formData.getAll("showPastDeadlines").map(String),
  });
  const sort = normalizeJobSort({
    sort: String(formData.get("sort") ?? ""),
    direction: String(formData.get("direction") ?? ""),
  }, seasonJobsDefaultSort);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    throw new Error("Filter name is required");
  }

  await insertSavedJobFilter({
    userId: user.id,
    name: name.slice(0, 80),
    q: filters.q,
    types: filters.types,
    regions: filters.regions,
    tenureTracks: filters.tenureTracks,
  });
  revalidatePath(basePath);
  redirect(buildJobFilterHref(filters, basePath, sort, seasonJobsDefaultSort));
}

export async function deleteSavedJobFilterAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const basePath = safeJobBasePath(String(formData.get("basePath") ?? ""));
  const filterId = String(formData.get("filterId") ?? "");
  if (filterId) {
    await deleteSavedJobFilter(filterId, user.id);
  }
  revalidatePath(basePath);
  redirect(basePath);
}

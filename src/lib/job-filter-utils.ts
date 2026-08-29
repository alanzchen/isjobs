import {
  jobTypes,
  regions,
  tenureTracks,
  type JobType,
  type Region,
  type TenureTrack,
} from "@/lib/domain-values";
import {
  jobSortQuery,
  nextJobSort,
  publicJobsDefaultSort,
  type JobSort,
  type JobSortKey,
} from "@/lib/job-sort";
import {
  universityResearchFilterLabel,
  universityResearchFilters,
  type UniversityResearchFilter,
} from "@/lib/university-records";
import { titleize } from "@/lib/utils";

export type SearchParamValue = string | string[] | undefined;

export type NormalizedJobFilters = {
  q: string;
  types: JobType[];
  regions: Region[];
  tenureTracks: TenureTrack[];
  researchClassifications: UniversityResearchFilter[];
};

export function normalizeJobFilters(params: {
  q?: SearchParamValue;
  type?: SearchParamValue;
  region?: SearchParamValue;
  tenureTrack?: SearchParamValue;
  research?: SearchParamValue;
}): NormalizedJobFilters {
  return {
    q: firstParam(params.q).trim(),
    types: normalizeValues(params.type, jobTypes),
    regions: normalizeValues(params.region, regions),
    tenureTracks: normalizeValues(params.tenureTrack, tenureTracks),
    researchClassifications: normalizeValues(params.research, universityResearchFilters),
  };
}

export function buildJobFilterHref(
  filters: NormalizedJobFilters,
  basePath = "/jobs",
  sort: JobSort = publicJobsDefaultSort,
  defaultSort: JobSort = publicJobsDefaultSort,
): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  for (const type of filters.types) {
    params.append("type", type);
  }
  for (const region of filters.regions) {
    params.append("region", region);
  }
  for (const tenureTrack of filters.tenureTracks) {
    params.append("tenureTrack", tenureTrack);
  }
  for (const research of filters.researchClassifications) {
    params.append("research", research);
  }
  for (const [name, value] of Object.entries(jobSortQuery(sort, defaultSort))) {
    params.set(name, value);
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function buildJobSortLinks(
  filters: NormalizedJobFilters,
  currentSort: JobSort,
  basePath = "/jobs",
  defaultSort: JobSort = publicJobsDefaultSort,
): Record<JobSortKey, string> {
  return {
    deadline: buildJobFilterHref(
      filters,
      basePath,
      nextJobSort(currentSort, "deadline"),
      defaultSort,
    ),
    posted: buildJobFilterHref(
      filters,
      basePath,
      nextJobSort(currentSort, "posted"),
      defaultSort,
    ),
    added: buildJobFilterHref(
      filters,
      basePath,
      nextJobSort(currentSort, "added"),
      defaultSort,
    ),
  };
}

export function normalizeJobPage(value: SearchParamValue): number {
  const candidate = firstParam(value);
  if (!/^\d+$/.test(candidate)) return 1;
  const page = Number(candidate);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function buildJobPageHref(
  filters: NormalizedJobFilters,
  page: number,
  basePath = "/jobs",
  sort: JobSort = publicJobsDefaultSort,
  defaultSort: JobSort = publicJobsDefaultSort,
): string {
  const filterHref = buildJobFilterHref(filters, basePath, sort, defaultSort);
  if (!Number.isSafeInteger(page) || page <= 1) return filterHref;
  return `${filterHref}${filterHref.includes("?") ? "&" : "?"}page=${page}`;
}

export function safeJobBasePath(value: string | null | undefined): string {
  const candidate = value?.trim() ?? "";
  if (candidate === "/jobs" || /^\/seasons\/[a-zA-Z0-9-]+$/.test(candidate)) {
    return candidate;
  }
  return "/jobs";
}

export function generateJobFilterName(filters: NormalizedJobFilters): string {
  const parts = [
    filters.q.trim(),
    filters.types.join(", "),
    filters.regions.join(", "),
    filters.tenureTracks.map(titleize).join(", "),
    filters.researchClassifications.map(universityResearchFilterLabel).join(", "),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" - ") : "All jobs";
}

function normalizeValues<const T extends readonly string[]>(
  value: SearchParamValue,
  allowed: T,
): Array<T[number]> {
  const allowedSet = new Set<string>(allowed);
  const seen = new Set<string>();
  return arrayParam(value).filter((item): item is T[number] => {
    const normalized = item.trim();
    if (!normalized || normalized === "all" || seen.has(normalized) || !allowedSet.has(normalized)) {
      return false;
    }
    seen.add(normalized);
    return true;
  });
}

function firstParam(value: SearchParamValue): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function arrayParam(value: SearchParamValue): string[] {
  if (Array.isArray(value)) {
    return value;
  }
  return value ? [value] : [];
}

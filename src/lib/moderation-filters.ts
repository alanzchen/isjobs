import { jobStatuses, type JobStatus } from "@/lib/domain-values";
import type { SearchParamValue } from "@/lib/job-filter-utils";
import { isSeasonSlug } from "@/lib/seasons";

export type ModerationStatusFilter = JobStatus | "active";
export type ModerationSuggestionFilter = "any" | "pending" | "none";
export type NormalizedModerationFilters = {
  q: string;
  seasonSlug: string;
  status: ModerationStatusFilter;
  suggestions: ModerationSuggestionFilter;
};

export function normalizeModerationFilters(params: {
  q?: SearchParamValue;
  season?: SearchParamValue;
  status?: SearchParamValue;
  suggestions?: SearchParamValue;
}): NormalizedModerationFilters {
  const q = firstParam(params.q).trim().slice(0, 200);
  const seasonCandidate = firstParam(params.season);
  const statusCandidate = firstParam(params.status);
  const status = statusCandidate === "active" || jobStatuses.includes(statusCandidate as JobStatus)
    ? statusCandidate as ModerationStatusFilter
    : "active";
  const suggestionsCandidate = firstParam(params.suggestions);
  const suggestions =
    suggestionsCandidate === "pending" || suggestionsCandidate === "none"
      ? suggestionsCandidate
      : "any";
  return {
    q,
    seasonSlug: isSeasonSlug(seasonCandidate) ? seasonCandidate : "",
    status,
    suggestions,
  };
}

export function buildModerationHref(filters: NormalizedModerationFilters, page = 1): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.seasonSlug) params.set("season", filters.seasonSlug);
  if (filters.status !== "active") params.set("status", filters.status);
  if (filters.suggestions !== "any") {
    params.set("suggestions", filters.suggestions);
  }
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/moderation/jobs?${query}` : "/moderation/jobs";
}

function firstParam(value: SearchParamValue): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";

import { trackPublicJobFromListingAction } from "@/app/actions/applications";
import { useJobResultsNavigation } from "@/components/job-results-navigation";
import { useWebMcpTools } from "@/components/use-webmcp-tools";
import {
  jobTypes,
  regions,
  tenureTracks,
  type JobType,
  type Region,
  type TenureTrack,
} from "@/lib/domain-values";
import {
  buildJobFilterHref,
  type NormalizedJobFilters,
} from "@/lib/job-filter-utils";
import type { JobSort, JobSortKey, SortDirection } from "@/lib/job-sort";
import type { PublicJobRecord } from "@/lib/public-records";
import {
  universityResearchFilters,
  type UniversityResearchFilter,
} from "@/lib/university-records";
import {
  requireWebMcpObject,
  webMcpIdempotentWriteAnnotations,
  webMcpNavigationAnnotations,
  webMcpReadOnlyAnnotations,
  type WebMcpTool,
} from "@/lib/webmcp";

type NavigateJobResults = (
  href: string,
  options?: { replace?: boolean; scroll?: boolean },
) => void;

type TrackPublicJob = typeof trackPublicJobFromListingAction;

type SeasonSiteToolsOptions = {
  season: { slug: string; name: string };
  page: number;
  filters: NormalizedJobFilters;
  sort: JobSort;
  totalCount: number;
  jobs: readonly PublicJobRecord[];
  navigate: NavigateJobResults;
  refresh: () => void;
  trackPublicJob?: TrackPublicJob;
};

type SeasonSiteToolsProps = Omit<
  SeasonSiteToolsOptions,
  "navigate" | "refresh" | "trackPublicJob"
> & {
  enableTrackerTool: boolean;
};

const jobSortKeys = ["deadline", "posted", "added"] as const;
const sortDirections = ["asc", "desc"] as const;

const filterInputSchema = {
  type: "object",
  properties: {
    q: {
      type: "string",
      maxLength: 200,
      description: "Position, university, or department search. Use an empty string to clear it.",
    },
    types: {
      type: "array",
      items: { type: "string", enum: [...jobTypes] },
      uniqueItems: true,
      maxItems: jobTypes.length,
      description: "Job types to show. Use an empty array to clear this filter.",
    },
    regions: {
      type: "array",
      items: { type: "string", enum: [...regions] },
      uniqueItems: true,
      maxItems: regions.length,
      description: "Regions to show. Use an empty array to clear this filter.",
    },
    tenureTracks: {
      type: "array",
      items: { type: "string", enum: [...tenureTracks] },
      uniqueItems: true,
      maxItems: tenureTracks.length,
      description: "Tenure-track categories to show. Use an empty array to clear this filter.",
    },
    researchClassifications: {
      type: "array",
      items: { type: "string", enum: [...universityResearchFilters] },
      uniqueItems: true,
      maxItems: universityResearchFilters.length,
      description: "Carnegie research designations to show. Use an empty array to clear this filter.",
    },
    sort: {
      type: "object",
      properties: {
        key: { type: "string", enum: [...jobSortKeys] },
        direction: { type: "string", enum: [...sortDirections] },
      },
      required: ["key", "direction"],
      additionalProperties: false,
      description: "How to sort the visible jobs.",
    },
  },
  minProperties: 1,
  additionalProperties: false,
} as const;

export function SeasonSiteTools({
  enableTrackerTool,
  season,
  page,
  filters,
  sort,
  totalCount,
  jobs,
}: SeasonSiteToolsProps) {
  const navigation = useJobResultsNavigation();
  const router = useRouter();
  const tools = useMemo(
    () => createSeasonSiteTools({
      season,
      page,
      filters,
      sort,
      totalCount,
      jobs,
      navigate: navigation ?? ((href, options) => {
        router.replace(href, { scroll: options?.scroll ?? true });
      }),
      refresh: () => router.refresh(),
      trackPublicJob: enableTrackerTool
        ? trackPublicJobFromListingAction
        : undefined,
    }),
    [enableTrackerTool, filters, jobs, navigation, page, router, season, sort, totalCount],
  );
  useWebMcpTools(tools);
  return null;
}

export function createSeasonSiteTools({
  season,
  page,
  filters,
  sort,
  totalCount,
  jobs,
  navigate,
  refresh,
  trackPublicJob,
}: SeasonSiteToolsOptions): WebMcpTool[] {
  const visibleJobsBySlug = new Map(jobs.map((job) => [job.slug, job]));

  const tools: WebMcpTool[] = [
    {
      name: "read_current_job_results",
      description:
        "Read the structured jobs, active filters, sort, and counts currently visible on this IS Jobs season page. This does not search beyond the visible result page.",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      annotations: webMcpReadOnlyAnnotations,
      execute: (input) => {
        requireWebMcpObject(input, []);
        return {
          pageUrl: window.location.href,
          season,
          page,
          filters: copyFilters(filters),
          sort: { ...sort },
          totalCount,
          visibleCount: jobs.length,
          jobs: jobs.map((job) => ({
            slug: job.slug,
            positionName: job.positionName,
            university: job.university,
            schoolDepartment: job.schoolDepartment,
            type: [...job.type],
            tenureTrack: job.tenureTrack,
            region: job.region,
            deadline: job.deadline || null,
            deadlineIsPriority: job.deadlineIsPriority,
            postedOn: job.postedOn || null,
            addedToIsJobsAt: job.createdAt,
            originalPostingUrl: job.url,
            applicationUrl: job.applicationUrl || null,
            permalink: absoluteSiteUrl(`/jobs/${encodeURIComponent(job.slug)}`),
          })),
        };
      },
    },
    {
      name: "apply_current_job_filters",
      description:
        "Change filters or sorting on the current IS Jobs season page. Omitted fields keep their current values; an empty string or array clears that filter. This changes only the visible page and resets it to page 1.",
      inputSchema: filterInputSchema,
      annotations: webMcpNavigationAnnotations,
      execute: (input) => {
        const next = parseFilterUpdate(input, filters, sort);
        const href = buildJobFilterHref(next.filters, `/seasons/${season.slug}`, next.sort);
        navigate(href, { replace: true, scroll: false });
        return {
          seasonSlug: season.slug,
          href: absoluteSiteUrl(href),
          filters: next.filters,
          sort: next.sort,
        };
      },
    },
  ];

  if (trackPublicJob && jobs.length > 0) {
    tools.push({
      name: "ensure_visible_job_in_tracker",
      description:
        "Add one job visible on the current season page to the signed-in user's private tracker. If it is already tracked, return the existing tracker entry without creating a duplicate.",
      inputSchema: {
        type: "object",
        properties: {
          slug: {
            type: "string",
            pattern: "^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
            maxLength: 240,
            description: "The slug of a job on the current visible result page.",
          },
        },
        required: ["slug"],
        additionalProperties: false,
      },
      annotations: webMcpIdempotentWriteAnnotations,
      execute: async (input) => {
        const record = requireWebMcpObject(input, ["slug"]);
        if (typeof record.slug !== "string") {
          throw new Error("A visible job slug is required.");
        }
        const job = visibleJobsBySlug.get(record.slug);
        if (!job) {
          throw new Error("Choose a job from the current visible result page.");
        }

        const formData = new FormData();
        formData.set("jobId", job.id);
        let saved: Awaited<ReturnType<TrackPublicJob>>;
        try {
          saved = await trackPublicJob(formData);
        } catch (error) {
          throw safeTrackerError(error);
        }
        if (!saved.applicationId || !/^\d{4}$/.test(saved.seasonSlug)) {
          throw new Error("The tracker update returned an invalid result.");
        }

        refresh();
        const trackerHref = `/dashboard/tracker/${encodeURIComponent(saved.applicationId)}?season=${encodeURIComponent(saved.seasonSlug)}`;
        return {
          inTracker: true,
          slug: job.slug,
          applicationId: saved.applicationId,
          seasonSlug: saved.seasonSlug,
          trackerUrl: absoluteSiteUrl(trackerHref),
        };
      },
    });
  }

  return tools;
}

function parseFilterUpdate(
  input: unknown,
  currentFilters: NormalizedJobFilters,
  currentSort: JobSort,
): { filters: NormalizedJobFilters; sort: JobSort } {
  const record = requireWebMcpObject(
    input,
    ["q", "types", "regions", "tenureTracks", "researchClassifications", "sort"],
    { allowEmpty: false },
  );
  return {
    filters: {
      q: record.q === undefined
        ? currentFilters.q
        : readString(record.q, "q", 200).trim(),
      types: record.types === undefined
        ? [...currentFilters.types]
        : readEnumArray(record.types, "types", jobTypes),
      regions: record.regions === undefined
        ? [...currentFilters.regions]
        : readEnumArray(record.regions, "regions", regions),
      tenureTracks: record.tenureTracks === undefined
        ? [...currentFilters.tenureTracks]
        : readEnumArray(record.tenureTracks, "tenureTracks", tenureTracks),
      researchClassifications: record.researchClassifications === undefined
        ? [...currentFilters.researchClassifications]
        : readEnumArray(
            record.researchClassifications,
            "researchClassifications",
            universityResearchFilters,
          ),
    },
    sort: record.sort === undefined ? { ...currentSort } : readSort(record.sort),
  };
}

function readString(value: unknown, field: string, maximumLength: number): string {
  if (typeof value !== "string" || value.length > maximumLength) {
    throw new Error(`${field} must be a string no longer than ${maximumLength} characters.`);
  }
  return value;
}

function readEnumArray<const T extends readonly string[]>(
  value: unknown,
  field: string,
  allowed: T,
): Array<T[number]> {
  if (!Array.isArray(value) || value.length > allowed.length) {
    throw new Error(`${field} must be an array with at most ${allowed.length} values.`);
  }
  const allowedValues = new Set<string>(allowed);
  const seen = new Set<string>();
  const parsed: Array<T[number]> = [];
  for (const candidate of value) {
    if (
      typeof candidate !== "string"
      || !allowedValues.has(candidate)
      || seen.has(candidate)
    ) {
      throw new Error(`${field} contains an invalid or duplicate value.`);
    }
    seen.add(candidate);
    parsed.push(candidate as T[number]);
  }
  return parsed;
}

function readSort(value: unknown): JobSort {
  const record = requireWebMcpObject(value, ["key", "direction"]);
  if (!jobSortKeys.includes(record.key as JobSortKey)) {
    throw new Error("sort.key is invalid.");
  }
  if (!sortDirections.includes(record.direction as SortDirection)) {
    throw new Error("sort.direction is invalid.");
  }
  if (Object.keys(record).length !== 2) {
    throw new Error("sort requires both key and direction.");
  }
  return {
    key: record.key as JobSortKey,
    direction: record.direction as SortDirection,
  };
}

function copyFilters(filters: NormalizedJobFilters): NormalizedJobFilters {
  return {
    q: filters.q,
    types: [...filters.types] as JobType[],
    regions: [...filters.regions] as Region[],
    tenureTracks: [...filters.tenureTracks] as TenureTrack[],
    researchClassifications: [
      ...filters.researchClassifications,
    ] as UniversityResearchFilter[],
  };
}

function absoluteSiteUrl(path: string): string {
  return new URL(path, window.location.origin).href;
}

function safeTrackerError(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  if (message === "You must sign in to continue") {
    return new Error("Your session expired. Sign in and try again.");
  }
  if (message === "Public job not found" || message === "Public job has no season") {
    return new Error(message);
  }
  return new Error("Unable to add this job to the tracker.");
}

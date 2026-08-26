import type { JobRecord } from "@/lib/db/types";

export type JobSortKey = "deadline" | "posted" | "added";
export type SortDirection = "asc" | "desc";
export type JobSort = Readonly<{
  key: JobSortKey;
  direction: SortDirection;
}>;

export const publicJobsDefaultSort = {
  key: "deadline",
  direction: "asc",
} as const satisfies JobSort;

export const seasonJobsDefaultSort = {
  key: "added",
  direction: "desc",
} as const satisfies JobSort;

export const privateJobsDefaultSort = {
  key: "added",
  direction: "desc",
} as const satisfies JobSort;

const defaultDirectionByKey: Record<JobSortKey, SortDirection> = {
  deadline: "asc",
  posted: "desc",
  added: "desc",
};

type JobSortParameter = string | string[] | null | undefined;

export function normalizeJobSort(
  params: {
    sort?: JobSortParameter;
    direction?: JobSortParameter;
  },
  fallback: JobSort = publicJobsDefaultSort,
): JobSort {
  const normalizedKey = firstParameter(params.sort);
  if (!isJobSortKey(normalizedKey)) {
    return fallback;
  }

  const normalizedDirection = firstParameter(params.direction);

  return {
    key: normalizedKey,
    direction: isSortDirection(normalizedDirection)
      ? normalizedDirection
      : defaultDirectionByKey[normalizedKey],
  };
}

export function nextJobSort(current: JobSort, key: JobSortKey): JobSort {
  if (current.key !== key) {
    return { key, direction: defaultDirectionByKey[key] };
  }

  return {
    key,
    direction: current.direction === "asc" ? "desc" : "asc",
  };
}

export function jobSortEquals(left: JobSort, right: JobSort): boolean {
  return left.key === right.key && left.direction === right.direction;
}

export function describeJobSort(sort: JobSort): string {
  if (sort.key === "deadline") {
    return `Deadline (${sort.direction === "asc" ? "soonest" : "latest"} first)`;
  }

  const label = sort.key === "posted" ? "Job posted" : "Added to IS Jobs";
  return `${label} (${sort.direction === "asc" ? "oldest" : "newest"} first)`;
}

export function jobSortQuery(
  sort: JobSort,
  defaultSort: JobSort,
): Record<string, string> {
  if (jobSortEquals(sort, defaultSort)) {
    return {};
  }

  return { sort: sort.key, direction: sort.direction };
}

export function sortJobsByDate(
  jobs: readonly JobRecord[],
  sort: JobSort,
): JobRecord[] {
  return [...jobs].sort((left, right) => compareJobsByDate(left, right, sort));
}

function compareJobsByDate(left: JobRecord, right: JobRecord, sort: JobSort): number {
  if (sort.key === "added") {
    const createdComparison = compareStrings(left.createdAt, right.createdAt, sort.direction);
    return createdComparison || compareStrings(left.id, right.id, sort.direction);
  }

  const leftDate = sort.key === "deadline" ? left.deadline : left.postedOn;
  const rightDate = sort.key === "deadline" ? right.deadline : right.postedOn;
  const dateComparison = compareOptionalDates(leftDate, rightDate, sort.direction);
  if (dateComparison !== 0) {
    return dateComparison;
  }

  const createdComparison = compareStrings(left.createdAt, right.createdAt, "desc");
  return createdComparison || compareStrings(left.id, right.id, "asc");
}

function compareOptionalDates(
  left: string,
  right: string,
  direction: SortDirection,
): number {
  if (!left && !right) {
    return 0;
  }
  if (!left) {
    return 1;
  }
  if (!right) {
    return -1;
  }
  return compareStrings(left, right, direction);
}

function compareStrings(left: string, right: string, direction: SortDirection): number {
  const comparison = left < right ? -1 : left > right ? 1 : 0;
  return direction === "asc" ? comparison : -comparison;
}

function firstParameter(value: JobSortParameter): string | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

function isJobSortKey(value: string | undefined): value is JobSortKey {
  return value === "deadline" || value === "posted" || value === "added";
}

function isSortDirection(value: string | undefined): value is SortDirection {
  return value === "asc" || value === "desc";
}

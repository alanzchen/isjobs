import type { Region } from "@/lib/domain";
import type { PublicJobRecord } from "@/lib/public-records";

export const publicUniversitiesPageSize = 50;
export const publicUniversityJobsPageSize = 50;
export const maximumUniversityPage = 10_000;
export const maximumUniversitySearchLength = 200;

export const universityResearchFilters = [
  "r1",
  "r2",
  "rcu",
  "none",
  "unavailable",
] as const;

export type UniversityResearchFilter = (typeof universityResearchFilters)[number];
export type UniversityClassificationScheme =
  | "carnegie_research"
  | "carnegie_institutional";

export type UniversityClassificationRecord = {
  scheme: UniversityClassificationScheme;
  editionYear: number;
  code: string;
  label: string;
  sourceName: string;
  sourceUrl: string;
  publishedOn: string;
  retrievedOn: string;
  license: string;
};

export type UniversityDirectoryRecord = {
  slug: string;
  name: string;
  city: string;
  stateProvince: string;
  country: string;
  region: Region;
  researchClassification: UniversityClassificationRecord | null;
  institutionalClassification: UniversityClassificationRecord | null;
  publishedSeasonCount: number;
  publishedJobCount: number;
  updatedAt: string;
};

export type UniversityProfileRecord = UniversityDirectoryRecord & {
  website: string;
};

export type UniversityDirectoryFilters = {
  q: string;
  research: UniversityResearchFilter | null;
  page: number;
};

export type UniversityDirectoryPage = {
  universities: UniversityDirectoryRecord[];
  totalCount: number;
};

export type UniversityJobsPage = {
  jobs: PublicJobRecord[];
  totalCount: number;
};

export type UniversitySitemapRecord = {
  slug: string;
  updatedAt: string;
};

export type UniversityDirectorySearchParams = {
  q?: string | string[];
  research?: string | string[];
  page?: string | string[];
};

export function normalizeUniversityDirectoryFilters(
  params: UniversityDirectorySearchParams,
): UniversityDirectoryFilters {
  const research = firstParam(params.research).trim().toLowerCase();
  return {
    q: firstParam(params.q).trim().slice(0, maximumUniversitySearchLength),
    research: isUniversityResearchFilter(research) ? research : null,
    page: normalizeUniversityPage(firstParam(params.page)),
  };
}

export function isUniversityResearchFilter(
  value: string,
): value is UniversityResearchFilter {
  return (universityResearchFilters as readonly string[]).includes(value);
}

export function universityResearchFilterLabel(value: UniversityResearchFilter): string {
  switch (value) {
    case "r1":
      return "R1";
    case "r2":
      return "R2";
    case "rcu":
      return "RCU — Research Colleges and Universities";
    case "none":
      return "No research designation";
    case "unavailable":
      return "Classification unavailable";
  }
}

export function universityResearchFilterCode(
  value: UniversityResearchFilter | null,
): string | null {
  switch (value) {
    case "r1":
      return "R1";
    case "r2":
      return "R2";
    case "rcu":
      return "RCU";
    case "none":
      return "-2";
    default:
      return null;
  }
}

export function safeExternalHttpUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const protocol = new URL(trimmed).protocol;
    return protocol === "http:" || protocol === "https:" ? trimmed : "";
  } catch {
    return "";
  }
}

function normalizeUniversityPage(value: string): number {
  if (!/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0
    ? Math.min(page, maximumUniversityPage)
    : 1;
}

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

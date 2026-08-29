import type { JobRecord } from "@/lib/db/types";
import type { JobType, Region, TenureTrack } from "@/lib/domain";
import {
  publicJobsDefaultSort,
  sortJobsByDate,
  type JobSort,
} from "@/lib/job-sort";
import type { PublicJobRecord } from "@/lib/public-records";
import {
  universityResearchFilterCode,
  type UniversityResearchFilter,
} from "@/lib/university-records";

export type PublicJobFilters = {
  q?: string;
  types?: JobType[];
  regions?: Region[];
  tenureTracks?: TenureTrack[];
  researchClassifications?: UniversityResearchFilter[];
  seasonSlug?: string;
  sort?: JobSort;
};

export type PublicJobFilterContext = {
  researchClassificationCode?: (job: JobRecord) => string | null;
};

const jobsCsvHeaders = [
  "Position",
  "University",
  "School/Department",
  "URL",
  "Type",
  "Tenure Track",
  "Deadline",
  "Deadline Is Priority",
  "Region",
  "Season",
  "Job Posted",
  "Application URL",
];

export function filterPublishedJobs(
  jobs: readonly JobRecord[],
  filters: PublicJobFilters = {},
  context: PublicJobFilterContext = {},
): JobRecord[] {
  const query = filters.q?.trim().toLowerCase();
  const selectedTypes = filters.types ?? [];
  const selectedRegions = filters.regions ?? [];
  const selectedTenureTracks = filters.tenureTracks ?? [];
  const selectedResearchClassifications = filters.researchClassifications ?? [];

  const matchingJobs = jobs.filter((job) => {
    if (job.status !== "published") {
      return false;
    }
    if (filters.seasonSlug && job.seasonSlug !== filters.seasonSlug) {
      return false;
    }
    if (selectedTypes.length > 0 && !job.type.some((type) => selectedTypes.includes(type))) {
      return false;
    }
    if (selectedRegions.length > 0 && !selectedRegions.includes(job.region)) {
      return false;
    }
    if (selectedTenureTracks.length > 0 && !selectedTenureTracks.includes(job.tenureTrack)) {
      return false;
    }
    if (selectedResearchClassifications.length > 0) {
      const researchCode = context.researchClassificationCode?.(job) ?? null;
      const matchesResearchClassification = selectedResearchClassifications.some(
        (classification) => classification === "unavailable"
          ? researchCode === null
          : researchCode === universityResearchFilterCode(classification),
      );
      if (!matchesResearchClassification) {
        return false;
      }
    }
    if (!query) {
      return true;
    }
    return [job.positionName, job.university, job.schoolDepartment, job.region, job.type.join(" ")]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  return sortJobsByDate(matchingJobs, filters.sort ?? publicJobsDefaultSort);
}

export function buildJobsCsv(jobs: PublicJobRecord[]): string {
  const rows = [
    jobsCsvHeaders,
    ...jobs.map((job) => [
      job.positionName,
      job.university,
      job.schoolDepartment,
      job.url,
      job.type.join("; "),
      job.tenureTrack,
      job.deadline,
      String(job.deadlineIsPriority),
      job.region,
      job.seasonSlug,
      job.postedOn,
      job.applicationUrl,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function csvCell(value: string): string {
  const neutralized = /^(?:[\t\r\n]|[\t\r\n ]*[=+\-@])/.test(value) ? `'${value}` : value;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

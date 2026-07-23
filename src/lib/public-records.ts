import type { JobRecord, SeasonRecord } from "@/lib/db/types";
import type { JobType, Region, TenureTrack } from "@/lib/domain";
import { formatSeasonName } from "@/lib/seasons";

export const publicJobEditFields = [
  "positionName",
  "university",
  "schoolDepartment",
  "url",
  "applicationUrl",
  "type",
  "tenureTrack",
  "deadline",
  "deadlineIsPriority",
  "postedOn",
  "region",
  "seasonSlug",
] as const;

export type PublicJobEditField = (typeof publicJobEditFields)[number];
export type PublicJobEditValue = string | string[] | boolean | null;

export type PublicJobEditChange = {
  field: PublicJobEditField;
  previousValue: PublicJobEditValue;
  newValue: PublicJobEditValue;
};

export type PublicJobEditRecord = {
  kind: "published" | "updated";
  editedAt: string;
  changes: PublicJobEditChange[];
};

export type PublicJobRecord = {
  id: string;
  slug: string;
  positionName: string;
  university: string;
  universityId: string | null;
  schoolDepartment: string;
  url: string;
  applicationUrl: string;
  type: JobType[];
  tenureTrack: TenureTrack;
  deadline: string;
  deadlineIsPriority: boolean;
  postedOn: string;
  region: Region;
  seasonSlug: string;
  seasonName: string;
  submitterName?: string;
  createdAt: string;
  updatedAt: string;
};

export type PublicJobDetailRecord = PublicJobRecord & {
  editHistory: PublicJobEditRecord[];
};

export type PublicSeasonMaintainerRecord = {
  name: string;
  affiliation: string;
  url: string;
  displayOrder: number;
};

export type PublicSeasonRecord = {
  slug: string;
  name: string;
  startsOn: string;
  endsOn: string;
  description: string;
  archiveNote: string;
  maintainers: PublicSeasonMaintainerRecord[];
  createdAt: string;
  updatedAt: string;
};

export function toPublicJobRecord(job: JobRecord): PublicJobRecord {
  return {
    id: job.id,
    slug: job.slug,
    positionName: job.positionName,
    university: job.university,
    universityId: job.universityId,
    schoolDepartment: job.schoolDepartment,
    url: job.url,
    applicationUrl: job.applicationUrl,
    type: [...job.type],
    tenureTrack: job.tenureTrack,
    deadline: job.deadline,
    deadlineIsPriority: job.deadlineIsPriority,
    postedOn: job.postedOn,
    region: job.region,
    seasonSlug: job.seasonSlug,
    seasonName: job.seasonSlug ? formatSeasonName(job.seasonSlug) : "Unassigned season",
    ...(!job.submitterAnonymous && job.submitterName
      ? { submitterName: job.submitterName }
      : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export function toPublicJobDetailRecord(job: JobRecord): PublicJobDetailRecord {
  const publicJob = toPublicJobRecord(job);
  return {
    ...publicJob,
    editHistory: [
      {
        kind: "published",
        editedAt: job.approvedAt ?? publicJob.createdAt,
        changes: [],
      },
    ],
  };
}

export function toPublicSeasonRecord(season: SeasonRecord): PublicSeasonRecord {
  return {
    slug: season.slug,
    name: formatSeasonName(season.slug),
    startsOn: season.startsOn,
    endsOn: season.endsOn,
    description: season.description,
    archiveNote: season.archiveNote,
    maintainers: season.maintainers.map((maintainer) => ({
      name: maintainer.name,
      affiliation: maintainer.affiliation,
      url: maintainer.url,
      displayOrder: maintainer.displayOrder,
    })),
    createdAt: season.createdAt,
    updatedAt: season.updatedAt,
  };
}

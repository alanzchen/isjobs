import type { JobRecord, SeasonRecord } from "@/lib/db/types";
import type { JobType, Region, TenureTrack } from "@/lib/domain";
import { formatSeasonName, isSeasonSlug } from "@/lib/seasons";

export type PublicJobRecord = {
  id: string;
  slug: string;
  positionName: string;
  university: string;
  universityId: string | null;
  schoolDepartment: string;
  url: string;
  type: JobType[];
  tenureTrack: TenureTrack;
  deadline: string;
  region: Region;
  seasonSlug: string;
  seasonName: string;
  submitterName?: string;
  createdAt: string;
  updatedAt: string;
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
    type: [...job.type],
    tenureTrack: job.tenureTrack,
    deadline: job.deadline,
    region: job.region,
    seasonSlug: job.seasonSlug,
    seasonName:
      job.seasonSlug && isSeasonSlug(job.seasonSlug)
        ? formatSeasonName(job.seasonSlug)
        : "Unassigned season",
    ...(!job.submitterAnonymous && job.submitterName
      ? { submitterName: job.submitterName }
      : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export function toPublicSeasonRecord(season: SeasonRecord): PublicSeasonRecord {
  return {
    slug: season.slug,
    name: isSeasonSlug(season.slug) ? formatSeasonName(season.slug) : season.name,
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

import type {
  ApplicationPriority,
  ApplicationStatus,
  JobStatus,
  JobType,
  Region,
  TenureTrack,
  UserRole,
} from "@/lib/domain";

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};

export type PublicUser = Omit<UserRecord, "passwordHash">;

export type SeasonMaintainerRecord = {
  id: string;
  seasonId: string;
  name: string;
  affiliation: string;
  url: string;
  displayOrder: number;
  userId: string | null;
};

export type SeasonRecord = {
  id: string;
  slug: string;
  name: string;
  startsOn: string;
  endsOn: string;
  description: string;
  archiveNote: string;
  maintainers: SeasonMaintainerRecord[];
  createdAt: string;
  updatedAt: string;
};

export type UniversityRecord = {
  id: string;
  name: string;
  slug: string;
  website: string;
  city: string;
  stateProvince: string;
  country: string;
  region: Region;
  createdAt: string;
  updatedAt: string;
};

export type UniversityAliasRecord = {
  id: string;
  universityId: string;
  alias: string;
};

export type JobRecord = {
  id: string;
  slug: string;
  positionName: string;
  university: string;
  universityId: string | null;
  schoolDepartment: string;
  url: string;
  canonicalUrl: string;
  type: JobType[];
  tenureTrack: TenureTrack;
  deadline: string;
  region: Region;
  status: JobStatus;
  source: string;
  seasonId: string | null;
  seasonSlug: string;
  seasonName: string;
  submittedBy: string | null;
  submitterAnonymous: boolean;
  submitterName?: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationRecord = {
  id: string;
  userId: string;
  jobId: string | null;
  externalTitle: string;
  externalOrganization: string;
  externalUrl: string;
  status: ApplicationStatus;
  priority: ApplicationPriority;
  deadline: string;
  notes: string;
  job?: Pick<JobRecord, "slug" | "positionName" | "university" | "region"> | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationEventRecord = {
  id: string;
  applicationId: string;
  userId: string;
  eventType: string;
  body: string;
  occurredAt: string;
};

export type SavedJobFilterRecord = {
  id: string;
  userId: string;
  name: string;
  q: string;
  types: JobType[];
  regions: Region[];
  createdAt: string;
  updatedAt: string;
};

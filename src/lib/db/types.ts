import type {
  ApplicationPriority,
  ApplicationStatus,
  JobStatus,
  JobType,
  Region,
  TenureTrack,
  UserRole,
} from "@/lib/domain";
import type {
  AuthenticatorTransportFuture,
  CredentialDeviceType,
} from "@simplewebauthn/server";

export type UserRecord = {
  id: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};

export type PublicUser = UserRecord;

export type PasskeyCredentialRecord = {
  id: string;
  userId: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: AuthenticatorTransportFuture[];
  deviceType: CredentialDeviceType;
  backedUp: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PasskeyCredentialWithUser = PasskeyCredentialRecord & {
  user: PublicUser;
};

export type WebAuthnCeremony = "registration" | "authentication";

export type WebAuthnChallengeRecord = {
  tokenHash: string;
  challenge: string;
  ceremony: WebAuthnCeremony;
  pendingUserId: string | null;
  pendingName: string | null;
  returnTo: string;
  expiresAt: string;
  createdAt: string;
};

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

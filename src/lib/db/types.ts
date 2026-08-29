import type {
  ApiScope,
  ApplicationPriority,
  ApplicationStatus,
  JobStatus,
  JobType,
  Region,
  TenureTrack,
  UserRole,
} from "@/lib/domain";
import type { UniversityResearchFilter } from "@/lib/university-records";
import type {
  AuthenticatorTransportFuture,
  CredentialDeviceType,
} from "@simplewebauthn/server";
import type {
  JobSuggestionChanges,
  JobSuggestionEvidence,
  JobSuggestionField,
  JobSuggestionReviewReason,
} from "@/lib/job-suggestions";

export type {
  ReviewableJobEditSuggestion,
  ReviewableSuggestionField,
} from "@/lib/job-suggestions";

export type UserRecord = {
  id: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};

export type PublicUser = UserRecord;

export type ModeratorSeasonGrant = {
  seasonId: string;
  seasonSlug: string;
  seasonName: string;
};

export type AdminUserSummary = UserRecord & {
  suspendedAt: string | null;
  hasPasskey: boolean;
  passwordUsername: string | null;
};

export type AdminUserRecord = AdminUserSummary & {
  seasonModeratorGrants: ModeratorSeasonGrant[];
};

export type PasskeyCredentialRecord = {
  id: string;
  userId: string;
  name: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: AuthenticatorTransportFuture[];
  deviceType: CredentialDeviceType;
  backedUp: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type NewPasskeyCredential = Omit<
  PasskeyCredentialRecord,
  "userId" | "lastUsedAt" | "createdAt" | "updatedAt"
>;

export type PasskeyCredentialSummary = Pick<
  PasskeyCredentialRecord,
  "id" | "name" | "deviceType" | "backedUp" | "lastUsedAt" | "createdAt"
>;

export type PasskeyCredentialDescriptor = Pick<PasskeyCredentialRecord, "id" | "transports">;

export type PasskeyCredentialWithUser = PasskeyCredentialRecord & {
  authGeneration: number;
  user: PublicUser;
};

export type PasskeyAdditionResult =
  | { status: "added"; authGeneration: number }
  | { status: "account-changed" }
  | { status: "limit-reached" };

export type PasskeyRevocationResult =
  | { status: "revoked"; authGeneration: number }
  | { status: "account-changed" }
  | { status: "not-found" }
  | { status: "last-sign-in-method" };

export type PasswordCredentialWithUser = {
  userId: string;
  authGeneration: number;
  username: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  user: PublicUser;
};

export type AccountCredentialSummary = {
  hasPasskey: boolean;
  passwordUsername: string | null;
};

export type WebAuthnCeremony = "registration" | "authentication";

export type WebAuthnChallengeRecord = {
  tokenHash: string;
  challenge: string;
  ceremony: WebAuthnCeremony;
  pendingUserId: string | null;
  pendingName: string | null;
  pendingAuthGeneration: number | null;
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
  applicationUrl: string;
  canonicalUrl: string;
  type: JobType[];
  tenureTrack: TenureTrack;
  deadline: string;
  deadlineIsPriority: boolean;
  postedOn: string;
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

export type JobEditSuggestionStatus =
  | "pending"
  | "accepted"
  | "partially_accepted"
  | "declined"
  | "superseded";

export type JobEditSuggestionSourceKind =
  | "personal_token"
  | "oauth_access";

export type JobEditSuggestionRecord = {
  id: string;
  jobId: string;
  jobSlug: string;
  status: JobEditSuggestionStatus;
  proposedChanges: JobSuggestionChanges;
  baseValues: JobSuggestionChanges;
  derivedFields: JobSuggestionField[];
  appliedChanges: JobSuggestionChanges;
  declinedFields: JobSuggestionField[];
  rationale: string;
  evidence: JobSuggestionEvidence[];
  confidence: number | null;
  baseJobUpdatedAt: string;
  baseUniversityId: string | null;
  baseSeasonId: string | null;
  proposedUniversityId: string | null;
  proposedSeasonId: string | null;
  contentHash: string;
  requestHash: string;
  externalId: string | null;
  submittedByUserId: string | null;
  submittedByTokenId: string | null;
  sourceKind: JobEditSuggestionSourceKind;
  sourceLabel: string;
  sourceOAuthClientId: string | null;
  reviewReason: JobSuggestionReviewReason | null;
  reviewNote: string;
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  resolvedAt: string | null;
  submittedAt: string;
  updatedAt: string;
};

export type JobEditSuggestionReceipt = {
  id: string;
  jobSlug: string;
  status: "pending";
  submittedAt: string;
  permalink: string;
};

export type JobEditSuggestionReviewResult = {
  suggestionId: string;
  status:
    | "accepted"
    | "partially_accepted"
    | "declined"
    | "superseded";
  changedJob: boolean;
  slug: string;
  previousSeasonSlug: string;
  nextSeasonSlug: string;
  appliedFields: JobSuggestionField[];
  declinedFields: JobSuggestionField[];
};

export type ApplicationRecord = {
  id: string;
  userId: string;
  jobId: string | null;
  seasonSlug: string;
  seasonName: string;
  externalTitle: string;
  externalOrganization: string;
  externalUrl: string;
  status: ApplicationStatus;
  priority: ApplicationPriority;
  deadline: string;
  notes: string;
  job?: Pick<JobRecord, "slug" | "positionName" | "university" | "region" | "status"> | null;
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
  tenureTracks: TenureTrack[];
  researchClassifications: UniversityResearchFilter[];
  createdAt: string;
  updatedAt: string;
};

export type ApiTokenKind = "personal" | "oauth_access";

export type ApiTokenRecord = {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  tokenKind: ApiTokenKind;
  scopes: ApiScope[];
  oauthClientId: string | null;
  resource: string | null;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type ApiTokenWithUser = ApiTokenRecord & {
  user: PublicUser;
};

export type OAuthClientRecord = {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: Array<"authorization_code" | "refresh_token">;
  tokenEndpointAuthMethod: "none";
  createdAt: string;
  updatedAt: string;
};

export type OAuthAuthorizationCodeRecord = {
  codeHash: string;
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: ApiScope[];
  resource: string;
  expiresAt: string;
  createdAt: string;
};

export type OAuthRefreshTokenRecord = {
  tokenHash: string;
  familyId: string;
  clientId: string;
  userId: string;
  scopes: ApiScope[];
  resource: string;
  expiresAt: string;
  revokedAt: string | null;
  replacedByHash: string | null;
  createdAt: string;
};

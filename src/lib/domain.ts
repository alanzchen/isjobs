import { z } from "zod";

export const userRoles = ["member", "trusted_submitter", "moderator", "admin"] as const;
export type UserRole = (typeof userRoles)[number];

export const jobStatuses = ["pending", "published", "archived", "rejected"] as const;
export type JobStatus = (typeof jobStatuses)[number];

export const jobTypes = [
  "Assistant Professor",
  "Associate Professor",
  "Professor",
  "Post-doc",
  "Other",
  "Teaching Faculty",
] as const;
export type JobType = (typeof jobTypes)[number];

export const tenureTracks = ["tenure_track", "non_tenure_track", "unsure"] as const;
export type TenureTrack = (typeof tenureTracks)[number];

export const regions = [
  "Africa",
  "Asia",
  "Europe",
  "Middle East",
  "North America",
  "Oceania",
  "Other",
  "South America",
] as const;
export type Region = (typeof regions)[number];

export const applicationStatuses = [
  "saved",
  "preparing",
  "applied",
  "screening",
  "interview",
  "campus_visit",
  "offer",
  "accepted",
  "rejected",
  "withdrawn",
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

export const applicationPriorities = ["low", "medium", "high"] as const;
export type ApplicationPriority = (typeof applicationPriorities)[number];

export const jobSubmissionSchema = z.object({
  seasonId: z.string().trim().optional().default(""),
  universityId: z.string().trim().optional().default(""),
  positionName: z.string().trim().min(3, "Position name is required"),
  university: z.string().trim().min(2, "University is required"),
  schoolDepartment: z.string().trim().optional().default(""),
  url: z.string().trim().url("A valid job URL is required"),
  type: z.array(z.enum(jobTypes)).min(1, "Select at least one job type"),
  tenureTrack: z.enum(tenureTracks),
  deadline: z.string().trim().optional().default(""),
  region: z.enum(regions),
  submitterAnonymous: z.boolean().optional().default(false),
});
export type JobSubmissionInput = z.infer<typeof jobSubmissionSchema>;

export const applicationSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
  externalTitle: z.string().trim().optional(),
  externalOrganization: z.string().trim().optional(),
  externalUrl: z.string().trim().url().optional().or(z.literal("")),
  status: z.enum(applicationStatuses),
  priority: z.enum(applicationPriorities).default("medium"),
  deadline: z.string().trim().optional().default(""),
  notes: z.string().trim().max(5000).optional().default(""),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

export type JobIdentity = {
  id: string;
  positionName: string;
  university: string;
  schoolDepartment?: string | null;
  url: string;
};

export function canPublishJobDirectly(role: UserRole): boolean {
  return role === "trusted_submitter" || canModerateJobs(role);
}

export function canModerateJobs(role: UserRole): boolean {
  return role === "moderator" || role === "admin";
}

export function canonicalizeUrl(rawUrl: string): string {
  const url = new URL(rawUrl.trim());
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) {
    const lowered = key.toLowerCase();
    if (
      lowered.startsWith("utm_") ||
      lowered === "fbclid" ||
      lowered === "gclid" ||
      lowered === "mc_cid" ||
      lowered === "mc_eid"
    ) {
      url.searchParams.delete(key);
    }
  }
  url.hostname = url.hostname.toLowerCase();
  const query = url.searchParams.toString();
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${url.hostname}${path}${query ? `?${query}` : ""}`;
}

export function detectDuplicateJob<T extends JobIdentity>(
  existingJobs: T[],
  candidate: Omit<JobIdentity, "id">,
): T | undefined {
  const candidateUrl = canonicalizeUrl(candidate.url);
  const byUrl = existingJobs.find((job) => canonicalizeUrl(job.url) === candidateUrl);
  if (byUrl) {
    return byUrl;
  }

  const candidateKey = normalizedJobTextKey(candidate);
  return existingJobs.find((job) => normalizedJobTextKey(job) === candidateKey);
}

export function slugifyJob(job: Pick<JobIdentity, "id" | "positionName" | "university">): string {
  const base = `${job.positionName} ${job.university}`
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)
    .replace(/-+$/g, "");
  return `${base}-${job.id}`;
}

export function nextApplicationStatus(
  current: ApplicationStatus,
  requested: ApplicationStatus,
): ApplicationStatus {
  if (requested === current) {
    return current;
  }
  if (isTerminalStatus(current)) {
    throw new Error(`Cannot move an application from ${current} to ${requested}`);
  }
  if (isTerminalStatus(requested)) {
    return requested;
  }

  const currentIndex = applicationStatuses.indexOf(current);
  const requestedIndex = applicationStatuses.indexOf(requested);
  if (requestedIndex < currentIndex) {
    throw new Error(`Cannot move an application from ${current} back to ${requested}`);
  }
  return requested;
}

export function correctApplicationStatus(
  _current: ApplicationStatus,
  requested: ApplicationStatus,
): ApplicationStatus {
  return requested;
}

function normalizedJobTextKey(job: Pick<JobIdentity, "positionName" | "university" | "schoolDepartment">) {
  return [job.positionName, job.university, job.schoolDepartment ?? ""].map(normalizeText).join("|");
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function isTerminalStatus(status: ApplicationStatus): boolean {
  return status === "accepted" || status === "rejected" || status === "withdrawn";
}

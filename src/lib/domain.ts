import { z } from "zod";

import {
  apiScopes,
  applicationPriorities,
  applicationStatuses,
  jobTypes,
  regions,
  tenureTracks,
  type ApplicationStatus,
  type UserRole,
} from "@/lib/domain-values";
import {
  jobSuggestionFields,
  jobSuggestionReviewReasons,
  type JobEditSuggestionReviewInput,
  type JobSuggestionEvidence,
} from "@/lib/job-suggestions";
import { seasonSlugPattern } from "@/lib/seasons";
import { universityResearchFilters } from "@/lib/university-records";

export * from "@/lib/domain-values";
export type {
  JobEditSuggestionReviewInput,
  JobSuggestionChanges,
  JobSuggestionEvidence,
  JobSuggestionField,
} from "@/lib/job-suggestions";

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

export const httpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .url("A valid URL is required")
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "Only HTTP and HTTPS URLs are allowed");

export const optionalHttpUrlSchema = z.union([z.literal(""), httpUrlSchema]);
export const uuidSchema = z.string().trim().uuid("A valid identifier is required");
export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, "Enter a valid date in YYYY-MM-DD format");
export const optionalIsoDateSchema = z.union([z.literal(""), isoDateSchema]);

const jobSubmissionFieldsSchema = z.object({
  seasonId: z.union([z.literal(""), uuidSchema]).optional().default(""),
  universityId: z.union([z.literal(""), uuidSchema]).optional().default(""),
  positionName: z.string().trim().min(3, "Position name is required").max(200),
  university: z.string().trim().min(2, "University is required").max(200),
  schoolDepartment: z.string().trim().max(300).optional().default(""),
  url: httpUrlSchema.describe("Original employer posting URL."),
  applicationUrl: optionalHttpUrlSchema
    .optional()
    .default("")
    .describe("Direct application URL, or an empty string when one is not available."),
  type: z
    .array(z.enum(jobTypes))
    .min(1, "Select at least one job type")
    .refine((values) => new Set(values).size === values.length, "Job types must be unique"),
  tenureTrack: z.enum(tenureTracks),
  deadline: optionalIsoDateSchema.optional().default(""),
  deadlineIsPriority: z
    .boolean()
    .optional()
    .default(false)
    .describe("Whether the deadline is a priority review date and applications may remain open."),
  postedOn: optionalIsoDateSchema.optional().default(""),
  region: z.enum(regions),
  submitterAnonymous: z.boolean().optional().default(false),
}).strict();

export const jobSubmissionSchema = jobSubmissionFieldsSchema.superRefine(
  validateDeadlinePolicy,
);
export type JobSubmissionInput = z.infer<typeof jobSubmissionSchema>;

const jobEditFieldsSchema = jobSubmissionFieldsSchema.omit({ submitterAnonymous: true });
export const jobEditSchema = jobEditFieldsSchema.superRefine(validateDeadlinePolicy);
export type JobEditInput = z.infer<typeof jobEditSchema>;

export const jobEditPatchSchema = z
  .object({
    seasonId: uuidSchema.optional(),
    seasonSlug: z
      .string()
      .trim()
      .length(4, "Season must be a four-digit starting year")
      .regex(seasonSlugPattern, "Season must be a four-digit starting year")
      .optional()
      .describe("Public four-digit season starting year; preferred over an internal season ID."),
    universityId: uuidSchema
      .optional()
      .describe("Canonical university identifier; its directory name and region take precedence."),
    positionName: jobEditFieldsSchema.shape.positionName.optional(),
    university: jobEditFieldsSchema.shape.university
      .optional()
      .describe("University name or alias; directory matches use the canonical name and region."),
    schoolDepartment: z.string().trim().max(300).optional(),
    url: jobEditFieldsSchema.shape.url.optional(),
    applicationUrl: optionalHttpUrlSchema
      .optional()
      .describe("Direct application URL; send an empty string to clear it."),
    type: jobEditFieldsSchema.shape.type.optional(),
    tenureTrack: jobEditFieldsSchema.shape.tenureTrack.optional(),
    deadline: optionalIsoDateSchema.optional(),
    deadlineIsPriority: z
      .boolean()
      .optional()
      .describe("Whether the deadline is a priority review date and applications may remain open."),
    postedOn: optionalIsoDateSchema.optional(),
    region: jobEditFieldsSchema.shape.region
      .optional()
      .describe("Must match the canonical region when the job is linked to a directory university."),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "Provide at least one field to update")
  .refine(
    (input) => !(input.seasonId && input.seasonSlug),
    "Provide either seasonId or seasonSlug, not both",
  )
  .superRefine((input, context) => {
    if (input.deadline === "" && input.deadlineIsPriority) {
      context.addIssue({
        code: "custom",
        message: "Enter a deadline date before marking it as priority",
        path: ["deadlineIsPriority"],
      });
    }
  });
export type JobEditPatch = z.infer<typeof jobEditPatchSchema>;

export const jobSuggestionChangesSchema = z
  .object({
    seasonSlug: jobEditPatchSchema.shape.seasonSlug,
    positionName: jobEditPatchSchema.shape.positionName,
    university: jobEditPatchSchema.shape.university,
    schoolDepartment: jobEditPatchSchema.shape.schoolDepartment,
    url: jobEditPatchSchema.shape.url,
    applicationUrl: jobEditPatchSchema.shape.applicationUrl,
    type: jobEditPatchSchema.shape.type,
    tenureTrack: jobEditPatchSchema.shape.tenureTrack,
    deadline: jobEditPatchSchema.shape.deadline,
    deadlineIsPriority: jobEditPatchSchema.shape.deadlineIsPriority,
    postedOn: jobEditPatchSchema.shape.postedOn,
    region: jobEditPatchSchema.shape.region,
  })
  .strict()
  .refine(
    (changes) =>
      Object.values(changes).some((value) => value !== undefined),
    "Provide at least one proposed change",
  )
  .superRefine((changes, context) => {
    if (changes.deadline === "" && changes.deadlineIsPriority) {
      context.addIssue({
        code: "custom",
        message: "Enter a deadline date before marking it as priority",
        path: ["deadlineIsPriority"],
      });
    }
  });

export const jobSuggestionEvidenceSchema: z.ZodType<JobSuggestionEvidence> = z
  .object({
    url: httpUrlSchema,
    title: z.string().trim().min(1, "Evidence title is required").max(160),
    quote: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const jobEditSuggestionSchema = z
  .object({
    changes: jobSuggestionChangesSchema,
    rationale: z
      .string()
      .trim()
      .min(1, "A rationale is required")
      .max(2000),
    evidence: z.array(jobSuggestionEvidenceSchema).min(1).max(5),
    confidence: z.number().min(0).max(1).optional(),
    externalId: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type JobEditSuggestionInput = z.infer<typeof jobEditSuggestionSchema>;

export const jobSuggestionReviewReasonSchema = z.enum(
  jobSuggestionReviewReasons,
);

export const jobSuggestionReviewSchema: z.ZodType<JobEditSuggestionReviewInput> =
  z.discriminatedUnion("decision", [
    z
      .object({
        suggestionId: uuidSchema,
        decision: z.literal("accept"),
        fields: z
          .array(z.enum(jobSuggestionFields))
          .min(1)
          .max(jobSuggestionFields.length)
          .refine(
            (fields) => new Set(fields).size === fields.length,
            "Selected fields must be unique",
          ),
      })
      .strict(),
    z
      .object({
        suggestionId: uuidSchema,
        decision: z.literal("decline"),
        reason: jobSuggestionReviewReasonSchema,
        note: z.string().trim().max(1000).optional().default(""),
      })
      .strict(),
  ]);

export const applicationSchema = z.object({
  seasonId: uuidSchema.optional(),
  jobId: uuidSchema.optional(),
  externalTitle: z.string().trim().max(200).optional(),
  externalOrganization: z.string().trim().max(200).optional(),
  externalUrl: optionalHttpUrlSchema.optional(),
  status: z.enum(applicationStatuses).default("saved"),
  priority: z.enum(applicationPriorities).default("medium"),
  deadline: optionalIsoDateSchema.optional().default(""),
  notes: z.string().trim().max(5000).optional().default(""),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

export const trackerApplicationCreateSchema = applicationSchema
  .omit({ seasonId: true })
  .extend({
    seasonSlug: z
      .string()
      .trim()
      .length(4, "Season must be a four-digit starting year")
      .regex(seasonSlugPattern, "Season must be a four-digit starting year")
      .optional(),
  })
  .strict()
  .superRefine((input, context) => {
    const externalFields = [input.externalTitle, input.externalOrganization, input.externalUrl];
    if (input.jobId && externalFields.some((value) => value !== undefined)) {
      context.addIssue({
        code: "custom",
        message: "Public jobs cannot include external opportunity fields",
        path: ["jobId"],
      });
    }
    if (input.jobId && input.seasonSlug !== undefined) {
      context.addIssue({
        code: "custom",
        message: "A public job determines its tracker season",
        path: ["seasonSlug"],
      });
    }
    if (!input.jobId && !input.externalTitle?.trim()) {
      context.addIssue({
        code: "custom",
        message: "An external opportunity title is required when jobId is omitted",
        path: ["externalTitle"],
      });
    }
  });

export const trackerApplicationPatchSchema = z
  .object({
    externalTitle: z.string().trim().max(200).optional(),
    externalOrganization: z.string().trim().max(200).optional(),
    externalUrl: optionalHttpUrlSchema.optional(),
    status: z.enum(applicationStatuses).optional(),
    priority: z.enum(applicationPriorities).optional(),
    deadline: optionalIsoDateSchema.optional(),
    notes: z.string().trim().max(5000).optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "Provide at least one field to update");
export type TrackerApplicationPatch = z.infer<typeof trackerApplicationPatchSchema>;

export const trackerEventSchema = z
  .object({
    eventType: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .regex(/^[a-z][a-z0-9_-]*$/, "Event type must use lowercase letters, numbers, underscores, or hyphens")
      .default("note"),
    body: z.string().trim().min(1, "Event body is required").max(5000),
    occurredAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();
export type TrackerEventInput = z.infer<typeof trackerEventSchema>;

export const apiTokenCreateSchema = z
  .object({
    name: z.string().trim().min(1, "Token name is required").max(100),
    scopes: z
      .array(z.enum(apiScopes))
      .min(1)
      .max(apiScopes.length)
      .refine((values) => new Set(values).size === values.length, "Scopes must be unique"),
    expiresInDays: z.number().int().min(1).max(365).default(90),
  })
  .strict();
export type ApiTokenCreateInput = z.infer<typeof apiTokenCreateSchema>;

export const apiJobFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  seasonSlug: z
    .string()
    .length(4, "Season must be a four-digit starting year")
    .regex(seasonSlugPattern, "Season must be a four-digit starting year")
    .optional(),
  types: z.array(z.enum(jobTypes)).max(jobTypes.length).optional(),
  regions: z.array(z.enum(regions)).max(regions.length).optional(),
  researchClassifications: z
    .array(z.enum(universityResearchFilters))
    .max(universityResearchFilters.length)
    .optional()
    .describe(
      "Latest Carnegie Research Activity Designations for matched U.S. institutions. `none` is Carnegie's official no-designation value; `unavailable` covers non-U.S. or unmatched schools.",
    ),
  limit: z.number().int().min(1).max(1000).optional(),
  offset: z.number().int().min(0).max(10000).optional(),
});
export type ApiJobFilters = z.infer<typeof apiJobFiltersSchema>;

export const apiJobSlugSchema = z
  .string()
  .min(1, "Job slug is required")
  .max(240)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "Job slug is invalid");

export type JobIdentity = {
  id: string;
  seasonId: string | null;
  positionName: string;
  university: string;
  schoolDepartment?: string | null;
  url: string;
};

function validateDeadlinePolicy(
  input: { deadline: string; deadlineIsPriority: boolean },
  context: z.RefinementCtx,
): void {
  if (input.deadlineIsPriority && !input.deadline) {
    context.addIssue({
      code: "custom",
      message: "Enter a deadline date before marking it as priority",
      path: ["deadlineIsPriority"],
    });
  }
}

export function canPublishJobDirectly(role: UserRole): boolean {
  return role === "trusted_submitter" || canModerateJobs(role);
}

export function canModerateJobs(role: UserRole): boolean {
  return role === "moderator" || role === "admin";
}

export function canManageUsers(role: UserRole): boolean {
  return role === "admin";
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
  return `${url.protocol}//${url.host}${path}${query ? `?${query}` : ""}`;
}

export function safeReturnTo(value: string | null | undefined, fallback = "/dashboard"): string {
  const candidate = value?.trim();
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) {
    return fallback;
  }

  try {
    const base = new URL("https://isjobs.invalid");
    const resolved = new URL(candidate, base);
    if (resolved.origin !== base.origin || !resolved.pathname.startsWith("/")) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return fallback;
  }
}

export function detectDuplicateJob<T extends JobIdentity>(
  existingJobs: T[],
  candidate: Omit<JobIdentity, "id">,
): T | undefined {
  const candidateUrl = canonicalizeUrl(candidate.url);
  const seasonJobs = existingJobs.filter((job) => job.seasonId === candidate.seasonId);
  const byUrl = seasonJobs.find((job) => canonicalizeUrl(job.url) === candidateUrl);
  if (byUrl) {
    return byUrl;
  }

  const candidateKey = normalizedJobTextKey(candidate);
  return seasonJobs.find((job) => normalizedJobTextKey(job) === candidateKey);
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
  return base ? `${base}-${job.id}` : job.id;
}

export type ApplicationStatusChangeResult = {
  changed: boolean;
  previousStatus: ApplicationStatus;
  status: ApplicationStatus;
  noteRecorded: boolean;
  notesReplaced: boolean;
};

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

function isValidIsoDate(value: string): boolean {
  if (!isoDatePattern.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

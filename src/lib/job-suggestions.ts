import { jobTypes } from "@/lib/domain-values";

export const jobSuggestionFields = [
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

export type JobSuggestionField = (typeof jobSuggestionFields)[number];
export type PublicJobEditValue = string | string[] | boolean | null;

type JobSuggestionValueByField = {
  positionName: string;
  university: string;
  schoolDepartment: string;
  url: string;
  applicationUrl: string;
  type: string[];
  tenureTrack: string;
  deadline: string;
  deadlineIsPriority: boolean;
  postedOn: string;
  region: string;
  seasonSlug: string;
};

export type JobSuggestionChanges = {
  [Field in JobSuggestionField]?: JobSuggestionValueByField[Field];
};

export type JobSuggestionEvidence = {
  url: string;
  title: string;
  quote: string;
};

export const jobSuggestionReviewReasons = [
  "incorrect",
  "insufficient_evidence",
  "duplicate",
  "outdated",
  "other",
] as const;

export type JobSuggestionReviewReason =
  (typeof jobSuggestionReviewReasons)[number];

export type JobEditSuggestionReviewInput =
  | {
      suggestionId: string;
      decision: "accept";
      fields: JobSuggestionField[];
    }
  | {
      suggestionId: string;
      decision: "decline";
      reason: JobSuggestionReviewReason;
      note: string;
    };

export const jobSuggestionFieldLabels: Record<JobSuggestionField, string> = {
  positionName: "Position",
  university: "University",
  schoolDepartment: "School or department",
  url: "Original post URL",
  applicationUrl: "Application URL",
  type: "Type",
  tenureTrack: "Track",
  deadline: "Deadline",
  deadlineIsPriority: "Deadline policy",
  postedOn: "Job posted",
  region: "Region",
  seasonSlug: "Season",
};

export type JobSuggestionFieldState =
  | "ready"
  | "already_current"
  | "conflict"
  | "invalid";

export type JobSuggestionDependencyGroup =
  | "university"
  | "deadline"
  | "season";

export type ReviewableSuggestionField = {
  field: JobSuggestionField;
  label: string;
  baseValue: PublicJobEditValue;
  currentValue: PublicJobEditValue;
  proposedValue: PublicJobEditValue;
  state: JobSuggestionFieldState;
  derived: boolean;
  dependencyGroup?: JobSuggestionDependencyGroup;
};

export type ReviewableJobEditSuggestion = {
  id: string;
  jobId: string;
  jobSlug: string;
  sourceKind: "personal_token" | "oauth_access";
  sourceLabel: string;
  submittedAt: string;
  rationale: string;
  evidence: JobSuggestionEvidence[];
  confidence?: number;
  fields: ReviewableSuggestionField[];
};

export type JobSuggestionReviewActionState =
  | {
      status: "idle";
      message: "";
    }
  | {
      status: "success";
      message: string;
      suggestionId: string;
      resolution:
        | "accepted"
        | "partially_accepted"
        | "declined"
        | "superseded";
      appliedFields: JobSuggestionField[];
      declinedFields: JobSuggestionField[];
    }
  | {
      status: "error";
      message: string;
      code?:
        | "conflict"
        | "permission"
        | "already_resolved"
        | "invalid";
      suggestionId?: string;
      correlationId?: string;
    };

export const initialJobSuggestionReviewActionState: JobSuggestionReviewActionState = {
  status: "idle",
  message: "",
};

export type PublicJobEditValueSource = {
  [Field in JobSuggestionField]: JobSuggestionValueByField[Field];
};

const dependencyGroups: Record<
  JobSuggestionDependencyGroup,
  readonly JobSuggestionField[]
> = {
  university: ["university", "region"],
  deadline: ["deadline", "deadlineIsPriority"],
  season: ["seasonSlug"],
};

const jobTypeOrder = new Map<string, number>(
  jobTypes.map((value, index) => [value, index]),
);

export function classifySuggestionField(
  baseValue: PublicJobEditValue,
  currentValue: PublicJobEditValue,
  proposedValue: PublicJobEditValue,
  field?: JobSuggestionField,
): Exclude<JobSuggestionFieldState, "invalid"> {
  if (publicJobEditValuesEqual(currentValue, proposedValue, field)) {
    return "already_current";
  }
  if (publicJobEditValuesEqual(currentValue, baseValue, field)) {
    return "ready";
  }
  return "conflict";
}

export function publicJobEditValuesEqual(
  left: PublicJobEditValue,
  right: PublicJobEditValue,
  field?: JobSuggestionField,
): boolean {
  return (
    JSON.stringify(normalizePublicJobEditValue(left, field))
    === JSON.stringify(normalizePublicJobEditValue(right, field))
  );
}

export function suggestionDependencyGroup(
  field: JobSuggestionField,
): JobSuggestionDependencyGroup | undefined {
  for (const [group, fields] of Object.entries(dependencyGroups) as Array<
    [JobSuggestionDependencyGroup, readonly JobSuggestionField[]]
  >) {
    if (fields.includes(field)) {
      return group;
    }
  }
  return undefined;
}

export function expandSuggestionFieldSelection(
  selectedFields: readonly JobSuggestionField[],
  availableFields: readonly JobSuggestionField[] = jobSuggestionFields,
): JobSuggestionField[] {
  const available = new Set(availableFields);
  const expanded = new Set(
    selectedFields.filter((field) => available.has(field)),
  );

  for (const field of selectedFields) {
    const group = suggestionDependencyGroup(field);
    if (!group) continue;
    for (const groupedField of dependencyGroups[group]) {
      if (available.has(groupedField)) {
        expanded.add(groupedField);
      }
    }
  }

  return jobSuggestionFields.filter((field) => expanded.has(field));
}

export function getPublicJobEditValues(
  job: PublicJobEditValueSource,
  fields: readonly JobSuggestionField[] = jobSuggestionFields,
): JobSuggestionChanges {
  const values: JobSuggestionChanges = {};
  const output = values as Record<JobSuggestionField, PublicJobEditValue>;
  for (const field of jobSuggestionFields) {
    if (!fields.includes(field)) continue;
    const value = job[field];
    output[field] = Array.isArray(value) ? [...value] : value;
  }
  return values;
}

export function formatPublicJobEditValue(
  field: JobSuggestionField,
  value: PublicJobEditValue,
): string {
  if (
    value === null
    || value === ""
    || (Array.isArray(value) && value.length === 0)
  ) {
    return "Not specified";
  }
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (field === "deadlineIsPriority") {
    return value ? "Priority, then rolling" : "Final deadline";
  }
  if (typeof value !== "string") {
    return String(value);
  }
  if (field === "deadline" || field === "postedOn") {
    return new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
  }
  if (field === "tenureTrack") {
    return value
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }
  return value;
}

export async function createSuggestionContentHash({
  jobId,
  proposedChanges,
}: {
  jobId: string;
  proposedChanges: JobSuggestionChanges;
}): Promise<string> {
  return sha256Hex(stableJson({
    jobId,
    proposedChanges: canonicalSuggestionChanges(proposedChanges),
  }));
}

export async function createSuggestionRequestHash({
  jobId,
  proposedChanges,
  rationale,
  evidence,
  confidence,
}: {
  jobId: string;
  proposedChanges: JobSuggestionChanges;
  rationale: string;
  evidence: readonly JobSuggestionEvidence[];
  confidence?: number;
}): Promise<string> {
  return sha256Hex(stableJson({
    jobId,
    proposedChanges: canonicalSuggestionChanges(proposedChanges),
    rationale,
    evidence,
    ...(confidence === undefined ? {} : { confidence }),
  }));
}

function canonicalSuggestionChanges(
  changes: JobSuggestionChanges,
): Record<string, PublicJobEditValue> {
  const canonical: Record<string, PublicJobEditValue> = {};
  for (const field of jobSuggestionFields) {
    if (!Object.prototype.hasOwnProperty.call(changes, field)) continue;
    const value = changes[field] as PublicJobEditValue | undefined;
    if (value !== undefined) {
      canonical[field] = normalizePublicJobEditValue(value, field);
    }
  }
  return canonical;
}

function normalizePublicJobEditValue(
  value: PublicJobEditValue,
  field?: JobSuggestionField,
): PublicJobEditValue {
  if (value === null) {
    return null;
  }
  if (Array.isArray(value)) {
    const unique = [...new Set(value.map((item) => item.trim()))];
    return unique.sort((left, right) => {
      if (field === "type") {
        const leftOrder = jobTypeOrder.get(left) ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = jobTypeOrder.get(right) ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      }
      return left.localeCompare(right);
    });
  }
  if (typeof value === "boolean") {
    return value;
  }
  const normalized = value.trim();
  if (!normalized) {
    return null;
  }
  if (
    (field === "deadline" || field === "postedOn")
    && /^\d{4}-\d{2}-\d{2}/.test(normalized)
  ) {
    return normalized.slice(0, 10);
  }
  return normalized;
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortJsonValue(value));
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, nested]) => nested !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, sortJsonValue(nested)]),
    );
  }
  return value;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

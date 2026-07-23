import {
  applicationSchema,
  detectDuplicateJob,
  jobSubmissionSchema,
  slugifyJob,
  type ApplicationInput,
  type JobIdentity,
  type JobStatus,
  type JobSubmissionInput,
  type UserRole,
} from "@/lib/domain";

export type Actor = {
  id: string;
  role: UserRole;
};

export type JobSubmissionResult = Omit<JobSubmissionInput, "seasonId" | "universityId"> & {
  id: string;
  slug: string;
  seasonId: string | null;
  universityId: string | null;
  status: JobStatus;
  submittedBy: string | null;
  submitterAnonymous: boolean;
  auditAction: "job.submitted" | "job.published.direct";
};

export type ApplicationDraft = ApplicationInput & {
  id: string;
  userId: string;
  auditAction: "application.created";
};

export async function createJobSubmission({
  actor,
  input,
  existingJobs,
}: {
  actor?: Actor;
  input: unknown;
  existingJobs: JobIdentity[];
}): Promise<JobSubmissionResult> {
  const parsed = jobSubmissionSchema.parse(input);
  const duplicate = detectDuplicateJob(existingJobs, {
    seasonId: parsed.seasonId || null,
    positionName: parsed.positionName,
    university: parsed.university,
    schoolDepartment: parsed.schoolDepartment,
    url: parsed.url,
  });

  if (duplicate) {
    throw new Error("This job appears to already exist in the public database");
  }

  const id = makeId("job");
  return {
    ...parsed,
    id,
    slug: slugifyJob({ ...parsed, id }),
    seasonId: parsed.seasonId || null,
    universityId: parsed.universityId || null,
    status: "published",
    submittedBy: actor?.id ?? null,
    submitterAnonymous: actor ? parsed.submitterAnonymous : true,
    auditAction: "job.published.direct",
  };
}

export function createApplicationDraft({
  actor,
  input,
}: {
  actor: Actor;
  input: unknown;
}): ApplicationDraft {
  const parsed = applicationSchema.parse(input);
  if (!parsed.jobId && !parsed.externalTitle?.trim()) {
    throw new Error("Track either a public job or an external opportunity title");
  }
  if (!parsed.jobId && !parsed.seasonId) {
    throw new Error("A tracker season is required for an external opportunity");
  }

  return {
    ...parsed,
    id: makeId("app"),
    userId: actor.id,
    auditAction: "application.created",
  };
}

export function createPrivateJobApplicationDraft({
  actor,
  input,
}: {
  actor: Actor;
  input: unknown;
}): ApplicationDraft {
  const parsed = jobSubmissionSchema.parse(input);

  return createApplicationDraft({
    actor,
    input: {
      seasonId: parsed.seasonId || undefined,
      externalTitle: parsed.positionName,
      externalOrganization: parsed.university,
      externalUrl: parsed.applicationUrl || parsed.url,
      status: "saved",
      priority: "medium",
      deadline: parsed.deadline,
      notes: buildPrivateJobNotes(parsed),
    },
  });
}

export function createPublicJobApplicationDraft({
  actor,
  jobId,
}: {
  actor: Actor;
  jobId: string;
}): ApplicationDraft {
  return createApplicationDraft({
    actor,
    input: {
      jobId,
      externalTitle: "",
      externalOrganization: "",
      externalUrl: "",
      status: "saved",
      priority: "medium",
      deadline: "",
      notes: "",
    },
  });
}

function buildPrivateJobNotes(job: JobSubmissionInput): string {
  return [
    job.schoolDepartment ? `Department: ${job.schoolDepartment}` : "",
    job.type.length ? `Type: ${job.type.join(", ")}` : "",
    `Track: ${formatStoredValue(job.tenureTrack)}`,
    job.postedOn ? `Job posted: ${job.postedOn}` : "",
    job.deadlineIsPriority ? "Deadline policy: Priority, then rolling" : "",
    `Region: ${job.region}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function formatStoredValue(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function makeId(prefix: string): string {
  const entropy =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${entropy}`;
}

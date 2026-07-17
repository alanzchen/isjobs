export type JobEditMode = "submission" | "moderation";

export type JobEditAccess = {
  jobId: string;
  mode: JobEditMode;
};

export function getJobEditHref({ jobId, mode }: JobEditAccess): string {
  return mode === "moderation"
    ? `/moderation/jobs/${jobId}/edit`
    : `/dashboard/submissions/${jobId}/edit`;
}

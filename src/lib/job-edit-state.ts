import type { JobEditInput } from "@/lib/domain";

export type JobEditValues = Omit<JobEditInput, "universityId"> & {
  applicationUrlSameAsOriginal: boolean;
};
export type JobEditFieldErrors = Partial<Record<keyof JobEditValues, string>>;

export type JobEditActionState = {
  status: "idle" | "error" | "success";
  message: string;
  fieldErrors: JobEditFieldErrors;
  values: JobEditValues;
};

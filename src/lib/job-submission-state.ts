import type { JobType, Region, TenureTrack } from "@/lib/domain";

export type JobSubmissionValues = {
  positionName: string;
  university: string;
  schoolDepartment: string;
  url: string;
  applicationUrl: string;
  applicationUrlSameAsOriginal: boolean;
  type: JobType[];
  tenureTrack: TenureTrack;
  deadline: string;
  deadlineIsPriority: boolean;
  postedOn: string;
  region: Region;
  submitterAnonymous: boolean;
  keepPrivate: boolean;
};

export type JobSubmissionFieldErrors = Partial<Record<keyof JobSubmissionValues, string>>;

export type JobSubmissionActionState = {
  status: "idle" | "error";
  message: string;
  fieldErrors: JobSubmissionFieldErrors;
  values: JobSubmissionValues;
};

export const initialJobSubmissionActionState: JobSubmissionActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: {
    positionName: "",
    university: "",
    schoolDepartment: "",
    url: "",
    applicationUrl: "",
    applicationUrlSameAsOriginal: false,
    type: [],
    tenureTrack: "tenure_track",
    deadline: "",
    deadlineIsPriority: false,
    postedOn: "",
    region: "North America",
    submitterAnonymous: false,
    keepPrivate: false,
  },
};

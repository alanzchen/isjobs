import type { ApplicationStatusChangeResult } from "@/lib/domain";

export type ApplicationStatusActionState = {
  status: "idle" | "error" | "success";
  message: string;
  result?: ApplicationStatusChangeResult;
};

export const initialApplicationStatusActionState: ApplicationStatusActionState = {
  status: "idle",
  message: "",
};

export type ModerationActionState = {
  status: "idle" | "error" | "success";
  message: string;
};

export const initialModerationActionState: ModerationActionState = {
  status: "idle",
  message: "",
};

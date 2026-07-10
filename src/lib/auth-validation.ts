import { createHash } from "node:crypto";

import { z } from "zod";

import { emailSchema, passwordSchema, safeReturnTo } from "@/lib/domain";

export type AuthFieldErrors = Partial<Record<"email" | "name" | "password", string>>;
export type AuthActionState = {
  status: "idle" | "error";
  message: string;
  fieldErrors: AuthFieldErrors;
  values: { email?: string; name?: string };
};

export const initialAuthActionState: AuthActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: {},
};

const nameSchema = z.string().trim().min(2, "Name must be at least 2 characters").max(100);
const returnToSchema = z
  .string()
  .optional()
  .transform((value) => safeReturnTo(value));

export const signInFormSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  returnTo: returnToSchema.default("/dashboard"),
});

export const signUpFormSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  returnTo: returnToSchema.default("/dashboard"),
});

export function authRateLimitKeys(email: string, clientAddress: string): string[] {
  return [
    `auth:account:${digest(email.trim().toLowerCase())}`,
    `auth:address:${digest(clientAddress.trim() || "unknown")}`,
  ];
}

export function authValidationErrorState(
  error: z.ZodError,
  values: AuthActionState["values"],
): AuthActionState {
  const fieldErrors: AuthFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if ((field === "email" || field === "name" || field === "password") && !fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  return {
    status: "error",
    message: "Check the highlighted fields and try again.",
    fieldErrors,
    values,
  };
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

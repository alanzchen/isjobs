import { createHash } from "node:crypto";

import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";

import { safeReturnTo } from "@/lib/domain";
import type { WebAuthnCeremony } from "@/lib/db/types";

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Display name must be at least 2 characters")
  .max(100, "Display name must be at most 100 characters");

export const passkeyNameSchema = z
  .string()
  .trim()
  .min(1, "Passkey name is required")
  .refine(
    (value) => [...value].length <= 80,
    "Passkey name must be at most 80 characters",
  );

export type DisplayNameActionState = {
  status: "idle" | "error";
  message: string;
  fieldError: string;
  value: string;
};

export const initialDisplayNameActionState: DisplayNameActionState = {
  status: "idle",
  message: "",
  fieldError: "",
  value: "",
};

const returnToSchema = z
  .string()
  .optional()
  .transform((value) => safeReturnTo(value));

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(32, "Username must be at most 32 characters")
  .regex(
    /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/,
    "Use letters, numbers, periods, hyphens, or underscores, and start and end with a letter or number",
  );

const passwordSchema = z
  .string()
  .transform((value) => value.normalize("NFC"))
  .refine(
    (value) => [...value].length >= 15,
    "Password must be at least 15 characters",
  )
  .refine(
    (value) => [...value].length <= 128,
    "Password must be at most 128 characters",
  )
  .refine(
    (value) => new TextEncoder().encode(value).length <= 512,
    "Password must be at most 512 bytes",
  );

export const currentPasswordProofSchema = z
  .string()
  .transform((value) => value.normalize("NFC"))
  .refine((value) => value.length > 0, "Enter your current password")
  .refine(
    (value) => new TextEncoder().encode(value).length <= 512,
    "Current password must be at most 512 bytes",
  );

const base64UrlSchema = z
  .string()
  .min(1)
  .max(64 * 1024)
  .regex(/^[A-Za-z0-9_-]+$/);

const authenticationResponseShape = z
  .object({
    id: base64UrlSchema,
    rawId: base64UrlSchema,
    response: z
      .object({
        clientDataJSON: base64UrlSchema,
        authenticatorData: base64UrlSchema,
        signature: base64UrlSchema,
        userHandle: base64UrlSchema.optional(),
      })
      .strict(),
    authenticatorAttachment: z.enum(["cross-platform", "platform"]).optional(),
    clientExtensionResults: z.record(z.string(), z.unknown()),
    type: z.literal("public-key"),
  })
  .strict();

export const authenticationResponseSchema = z.custom<AuthenticationResponseJSON>(
  (value) => authenticationResponseShape.safeParse(value).success,
);

export const registrationRequestSchema = z.object({
  name: displayNameSchema,
  returnTo: returnToSchema.default("/dashboard"),
});

export const authenticationRequestSchema = z.object({
  returnTo: returnToSchema.default("/dashboard"),
});

export const passwordSignInFormSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  returnTo: returnToSchema.default("/dashboard"),
});

export const passwordCredentialFormSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .superRefine((value, context) => {
    if (value.password !== value.confirmPassword) {
      context.addIssue({
        code: "custom",
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });

export const passwordResetFormSchema = z
  .object({
    currentPassword: currentPasswordProofSchema,
    password: passwordSchema,
    confirmPassword: passwordSchema,
  })
  .superRefine((value, context) => {
    if (value.password !== value.confirmPassword) {
      context.addIssue({
        code: "custom",
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });

export const passwordSignUpFormSchema = z
  .object({
    name: displayNameSchema,
    username: usernameSchema,
    password: passwordSchema,
    confirmPassword: passwordSchema,
    returnTo: returnToSchema.default("/dashboard"),
  })
  .superRefine((value, context) => {
    if (value.password !== value.confirmPassword) {
      context.addIssue({
        code: "custom",
        message: "Passwords do not match",
        path: ["confirmPassword"],
      });
    }
  });

export type PasswordAuthFieldErrors = Partial<
  Record<"confirmPassword" | "currentPassword" | "name" | "password" | "username", string>
>;

export type PasswordAuthActionState = {
  status: "idle" | "error";
  message: string;
  fieldErrors: PasswordAuthFieldErrors;
  values: { name?: string; username?: string };
};

export const initialPasswordAuthActionState: PasswordAuthActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: {},
};

export function authRateLimitKey(
  ceremony: WebAuthnCeremony,
  clientAddress: string,
): string {
  const address = clientAddress.trim() || "unknown";
  return `auth:${ceremony}:address:${digest(address)}`;
}

export function passwordAddressRateLimitKey(
  operation: "authentication" | "registration" | "reset",
  clientAddress: string,
): string {
  const address = clientAddress.trim() || "unknown";
  return `auth:password:${operation}:address:${digest(address)}`;
}

export function passwordAccountRateLimitKey(accountId: string): string {
  return `auth:password:account:${digest(accountId)}`;
}

export function passwordResetAccountRateLimitKey(accountId: string): string {
  return `auth:password:reset:account:${digest(accountId)}`;
}

export function authManagementAddressRateLimitKey(clientAddress: string): string {
  const address = clientAddress.trim() || "unknown";
  return `auth:management:address:${digest(address)}`;
}

export function authManagementAccountRateLimitKey(accountId: string): string {
  return `auth:management:account:${digest(accountId)}`;
}

export function passwordAuthValidationErrorState(
  error: z.ZodError,
  values: PasswordAuthActionState["values"],
): PasswordAuthActionState {
  const fieldErrors: PasswordAuthFieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === "confirmPassword" ||
        field === "currentPassword" ||
        field === "name" ||
        field === "password" ||
        field === "username") &&
      !fieldErrors[field]
    ) {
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

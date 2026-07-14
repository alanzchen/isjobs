import { createHash } from "node:crypto";

import { z } from "zod";

import { safeReturnTo } from "@/lib/domain";
import type { WebAuthnCeremony } from "@/lib/db/types";

const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(100, "Name must be at most 100 characters");

const returnToSchema = z
  .string()
  .optional()
  .transform((value) => safeReturnTo(value));

export const registrationRequestSchema = z.object({
  name: nameSchema,
  returnTo: returnToSchema.default("/dashboard"),
});

export const authenticationRequestSchema = z.object({
  returnTo: returnToSchema.default("/dashboard"),
});

export function authRateLimitKey(
  ceremony: WebAuthnCeremony,
  clientAddress: string,
): string {
  const address = clientAddress.trim() || "unknown";
  return `auth:${ceremony}:address:${digest(address)}`;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

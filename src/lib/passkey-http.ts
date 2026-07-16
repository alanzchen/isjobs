import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api-errors";
import { clientAddressFromHeaders } from "@/lib/client-address";
import { PasskeyAuthError } from "@/lib/passkey-auth";
import { PasswordAuthError } from "@/lib/password-auth";

export function clientAddress(request: Request): string {
  return clientAddressFromHeaders(request.headers);
}

export function passkeyErrorResponse(
  error: unknown,
  operation:
    | "registration"
    | "authentication"
    | "addition"
    | "management"
    | "password-addition"
    | "revocation",
): NextResponse {
  if (error instanceof PasskeyAuthError) {
    return errorJson(error.message, error.status);
  }
  if (error instanceof ApiError) {
    return errorJson(error.message, error.status);
  }
  if (error instanceof PasswordAuthError) {
    return errorJson(error.message, error.code === "rate-limited" ? 429 : 400);
  }

  const reference = randomUUID();
  const label =
    operation === "registration"
      ? "Account registration"
      : operation === "authentication"
        ? "Account sign-in"
        : operation === "addition"
          ? "Passkey addition"
          : operation === "management"
            ? "Sign-in method verification"
            : operation === "password-addition"
              ? "Password credential addition"
              : "Passkey revocation";
  const message =
    operation === "registration"
      ? "Unable to create an account"
      : operation === "authentication"
        ? "Unable to sign in"
        : operation === "addition"
          ? "Unable to add a passkey"
          : operation === "management"
            ? "Unable to verify a sign-in method"
            : operation === "password-addition"
              ? "Unable to add a username and password"
              : "Unable to revoke the passkey";
  console.error(`${label} failed`, { reference, error });
  return errorJson(`${message}. Reference: ${reference}`, 500);
}

function errorJson(message: string, status: number): NextResponse {
  return NextResponse.json(
    { message },
    { status, headers: { "cache-control": "no-store" } },
  );
}

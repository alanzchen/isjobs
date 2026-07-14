import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { PasskeyAuthError } from "@/lib/passkey-auth";

export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export function passkeyErrorResponse(
  error: unknown,
  operation: "registration" | "authentication",
): NextResponse {
  if (error instanceof PasskeyAuthError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }

  const reference = randomUUID();
  const label = operation === "registration" ? "Account registration" : "Account sign-in";
  const message = operation === "registration" ? "Unable to create an account" : "Unable to sign in";
  console.error(`${label} failed`, { reference, error });
  return NextResponse.json({ message: `${message}. Reference: ${reference}` }, { status: 500 });
}

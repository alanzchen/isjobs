import { NextResponse } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";

import { finishPasskeyRegistration } from "@/lib/passkey-auth";
import { passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const response = (await request.json()) as RegistrationResponseJSON;
    const result = await finishPasskeyRegistration(response);
    return NextResponse.json({ verified: true, redirectTo: result.redirectTo });
  } catch (error) {
    return passkeyErrorResponse(error, "registration");
  }
}

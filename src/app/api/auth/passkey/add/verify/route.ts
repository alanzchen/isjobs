import { NextResponse } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";

import { getCurrentUser } from "@/lib/auth";
import { finishPasskeyAddition } from "@/lib/passkey-auth";
import { passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to add a passkey." }, { status: 401 });
  }

  try {
    const response = (await request.json()) as RegistrationResponseJSON;
    const result = await finishPasskeyAddition(response, user);
    return NextResponse.json({ verified: true, redirectTo: result.redirectTo });
  } catch (error) {
    return passkeyErrorResponse(error, "addition");
  }
}

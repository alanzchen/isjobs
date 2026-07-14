import { NextResponse } from "next/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";

import { finishPasskeyAuthentication } from "@/lib/passkey-auth";
import { passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const response = (await request.json()) as AuthenticationResponseJSON;
    const result = await finishPasskeyAuthentication(response);
    return NextResponse.json({ verified: true, redirectTo: result.redirectTo });
  } catch (error) {
    return passkeyErrorResponse(error, "authentication");
  }
}

import { NextResponse } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { passkeyNameSchema } from "@/lib/auth-validation";
import { ApiError } from "@/lib/api-errors";
import { readJsonBody, requireSameOrigin } from "@/lib/api-request";
import { finishPasskeyAddition } from "@/lib/passkey-auth";
import { passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to add a passkey." }, { status: 401 });
  }

  try {
    requireSameOrigin(request);
    const parsed = z
      .object({
        name: passkeyNameSchema,
        response: z.custom<RegistrationResponseJSON>(
          (value) => typeof value === "object" && value !== null,
        ),
      })
      .strict()
      .safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "invalid_request", "Unable to add a passkey to this account");
    }

    const result = await finishPasskeyAddition(parsed.data.response, user, parsed.data.name);
    return NextResponse.json({ verified: true, redirectTo: result.redirectTo });
  } catch (error) {
    return passkeyErrorResponse(error, "addition");
  }
}

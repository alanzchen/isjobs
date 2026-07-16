import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import {
  authenticationResponseSchema,
  currentPasswordProofSchema,
  passkeyNameSchema,
} from "@/lib/auth-validation";
import { ApiError } from "@/lib/api-errors";
import { readJsonBody, requireSameOrigin } from "@/lib/api-request";
import {
  beginPasskeyAddition,
  finishPasskeyManagementAuthentication,
} from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";
import { verifyPasswordCredentialForAccount } from "@/lib/password-auth";

const requestSchema = z.union([
  z.object({ name: passkeyNameSchema, currentPassword: currentPasswordProofSchema }).strict(),
  z.object({ name: passkeyNameSchema, response: authenticationResponseSchema }).strict(),
]);

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to add a passkey." }, { status: 401 });
  }

  try {
    requireSameOrigin(request);
    const parsed = requestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "invalid_request", "Unable to add a passkey to this account");
    }

    const address = clientAddress(request);
    const authGeneration =
      "currentPassword" in parsed.data
        ? await verifyPasswordCredentialForAccount(
            user.id,
            parsed.data.currentPassword,
            address,
          )
        : await finishPasskeyManagementAuthentication(parsed.data.response, user);
    const options = await beginPasskeyAddition(
      user,
      parsed.data.name,
      authGeneration,
      address,
    );
    return NextResponse.json({ options });
  } catch (error) {
    return passkeyErrorResponse(error, "addition");
  }
}

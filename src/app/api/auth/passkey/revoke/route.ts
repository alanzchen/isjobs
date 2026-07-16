import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import {
  authenticationResponseSchema,
  currentPasswordProofSchema,
} from "@/lib/auth-validation";
import { ApiError } from "@/lib/api-errors";
import { readJsonBody, requireSameOrigin } from "@/lib/api-request";
import { finishPasskeyManagementAuthentication, revokePasskey } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";
import { verifyPasswordCredentialForAccount } from "@/lib/password-auth";

const credentialIdSchema = z.string().min(1).max(2048);
const requestSchema = z.union([
  z
    .object({
      credentialId: credentialIdSchema,
      currentPassword: currentPasswordProofSchema,
    })
    .strict(),
  z
    .object({ credentialId: credentialIdSchema, response: authenticationResponseSchema })
    .strict(),
]);

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to revoke a passkey." }, { status: 401 });
  }

  try {
    requireSameOrigin(request);
    const parsed = requestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "invalid_request", "Unable to revoke that passkey");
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
    await revokePasskey(user, parsed.data.credentialId, authGeneration);
    return NextResponse.json({ revoked: true });
  } catch (error) {
    return passkeyErrorResponse(error, "revocation");
  }
}

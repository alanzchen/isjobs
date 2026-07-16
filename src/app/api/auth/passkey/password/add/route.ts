import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import {
  authenticationResponseSchema,
  passwordAuthValidationErrorState,
  passwordCredentialFormSchema,
} from "@/lib/auth-validation";
import { ApiError } from "@/lib/api-errors";
import { apiJson, readJsonBody, requireSameOrigin } from "@/lib/api-request";
import { finishPasskeyManagementAuthentication } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";
import { addPasswordCredentialToAccount } from "@/lib/password-auth";

const requestSchema = z
  .object({
    username: z.unknown(),
    password: z.unknown(),
    confirmPassword: z.unknown(),
    response: authenticationResponseSchema,
  })
  .strict();

const redirectTo = "/dashboard/settings?added=password#sign-in-methods";

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return apiJson({ message: "Sign in to add a username and password." }, { status: 401 });
  }

  try {
    requireSameOrigin(request);
    const requestResult = requestSchema.safeParse(await readJsonBody(request));
    if (!requestResult.success) {
      throw new ApiError(400, "invalid_request", "Unable to add a username and password");
    }

    const credentialResult = passwordCredentialFormSchema.safeParse({
      username: requestResult.data.username,
      password: requestResult.data.password,
      confirmPassword: requestResult.data.confirmPassword,
    });
    if (!credentialResult.success) {
      const state = passwordAuthValidationErrorState(credentialResult.error, {});
      return apiJson(
        { message: state.message, fieldErrors: state.fieldErrors },
        { status: 400 },
      );
    }

    const authGeneration = await finishPasskeyManagementAuthentication(
      requestResult.data.response,
      user,
    );
    await addPasswordCredentialToAccount(
      user.id,
      {
        username: credentialResult.data.username,
        password: credentialResult.data.password,
      },
      authGeneration,
      clientAddress(request),
    );
    return apiJson({ added: true, redirectTo });
  } catch (error) {
    return passkeyErrorResponse(error, "password-addition");
  }
}

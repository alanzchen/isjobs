import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { ApiError } from "@/lib/api-errors";
import { readJsonBody, requireSameOrigin } from "@/lib/api-request";
import { beginPasskeyManagementAuthentication } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";

const requestSchema = z.object({}).strict();

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to verify a sign-in method." }, { status: 401 });
  }

  try {
    requireSameOrigin(request);
    const parsed = requestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      throw new ApiError(400, "invalid_request", "Unable to verify a sign-in method");
    }
    const options = await beginPasskeyManagementAuthentication(user, clientAddress(request));
    return NextResponse.json({ options });
  } catch (error) {
    return passkeyErrorResponse(error, "management");
  }
}

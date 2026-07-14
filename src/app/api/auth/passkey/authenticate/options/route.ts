import { NextResponse } from "next/server";

import { authenticationRequestSchema } from "@/lib/auth-validation";
import { beginPasskeyAuthentication } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = authenticationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Unable to start passkey sign-in." }, { status: 400 });
  }

  try {
    const options = await beginPasskeyAuthentication(
      parsed.data.returnTo,
      clientAddress(request),
    );
    return NextResponse.json({ options });
  } catch (error) {
    return passkeyErrorResponse(error, "authentication");
  }
}

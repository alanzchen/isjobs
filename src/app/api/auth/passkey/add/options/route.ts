import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { beginPasskeyAddition } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ message: "Sign in to add a passkey." }, { status: 401 });
  }

  try {
    const options = await beginPasskeyAddition(user, clientAddress(request));
    return NextResponse.json({ options });
  } catch (error) {
    return passkeyErrorResponse(error, "addition");
  }
}

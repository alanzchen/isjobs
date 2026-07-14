import { NextResponse } from "next/server";

import { registrationRequestSchema } from "@/lib/auth-validation";
import { beginPasskeyRegistration } from "@/lib/passkey-auth";
import { clientAddress, passkeyErrorResponse } from "@/lib/passkey-http";

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Enter a valid display name." }, { status: 400 });
  }
  const parsed = registrationRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Enter a valid display name." }, { status: 400 });
  }

  try {
    const options = await beginPasskeyRegistration(parsed.data, clientAddress(request));
    return NextResponse.json({ options });
  } catch (error) {
    return passkeyErrorResponse(error, "registration");
  }
}

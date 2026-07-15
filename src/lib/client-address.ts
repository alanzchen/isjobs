import { isIP } from "node:net";

type HeaderReader = {
  get(name: string): string | null;
};

export function clientAddressFromHeaders(headers: HeaderReader): string {
  const forwardedAddress = headers.get("x-forwarded-for")?.trim() ?? "";

  // Vercel overwrites X-Forwarded-For with the public client IP before invoking the app.
  // Reject chains and alternate headers instead of trusting values outside that contract.
  return isIP(forwardedAddress) ? forwardedAddress : "unknown";
}

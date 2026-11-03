import { isIP } from "node:net";

type HeaderReader = {
  get(name: string): string | null;
};

export function clientAddressFromHeaders(headers: HeaderReader): string {
  const forwardedAddress = headers.get("cf-connecting-ip")?.trim() ?? "";

  // Cloudflare supplies CF-Connecting-IP before invoking the Worker.
  // Reject chains and alternate headers instead of trusting values outside that contract.
  return isIP(forwardedAddress) ? forwardedAddress : "unknown";
}

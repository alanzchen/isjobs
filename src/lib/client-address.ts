import { isIP } from "node:net";

import { getCloudflareContext } from "@opennextjs/cloudflare";

type HeaderReader = {
  get(name: string): string | null;
};

export function clientAddressFromHeaders(headers: HeaderReader): string {
  const header = trustedAddressHeader();
  const forwardedAddress = header ? headers.get(header)?.trim() ?? "" : "";

  // Only trust the header supplied by the active host. Never choose a host from
  // incoming headers, or fall back to another host's header when one is absent.
  return isIP(forwardedAddress) ? forwardedAddress : "unknown";
}

function trustedAddressHeader(): string | undefined {
  try {
    if (getCloudflareContext().ctx) return "cf-connecting-ip";
  } catch {
    // Next development, builds, and the Vercel rollback host have no CF context.
  }
  // Vercel overwrites this header even when generic forwarding headers differ.
  // https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for
  return process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : undefined;
}

import { after } from "next/server";

const SAVE_PAGE_NOW = "https://web.archive.org/save";
const REQUEST_TIMEOUT_MS = 8_000;
const HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PRIVATE_DOMAIN = /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|test|invalid|example|onion|arpa|lan)$/;
const PRIVATE_PATH = /(?:^|\/)(?:auth|account|admin|apply|application|candidate|dashboard|invite|log-in|login|oauth|private|session|sign-in|signin|sso|token)(?:[./_=-]|$)/i;
const HIGH_ENTROPY_PATH = /(?:^|\/)(?:[a-f\d]{32,}|[A-Za-z\d_-]{45,})(?:\/|$)/i;
const TRACKING_QUERY = /^(?:utm_[a-z\d_]+|applySourceOverride|gclid|fbclid|msclkid)$/i;

// Exact HTTPS detail pages reviewed as public employer postings. This only overrides
// the long-path heuristic, never host approval or any other URL check. No route wildcards.
const REVIEWED_LONG_POSTING_URLS = new Set([
  // Middle Tennessee State University, public posting 498729.
  "https://careers.mtsu.edu/jobs/information-systems-and-analytics-tenure-track-faculty-murfreesboro-tennessee-tennessee-united-states",
]);

// Some public ATS pages use a query instead of the path as the posting locator.
// Allow only the documented public host/path/key shape, with a numeric value.
const PUBLIC_ID_QUERY: Record<string, { path: string; key: string }> = {
  "www.higheredjobs.com": { path: "/details.cfm", key: "JobCode" },
};

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

export function publicArchiveUrl(
  source: string,
  allowedHosts: ReadonlySet<string>,
): string | null {
  if (source.length > 2_048 || !/^https?:\/\//i.test(source) || /[\s\\]/.test(source) || hasControlCharacter(source)) {
    return null;
  }

  let url: URL;
  let path: string;
  try {
    url = new URL(source);
    path = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }

  const { hostname } = url;
  if (
    !HOSTNAME.test(hostname) || PRIVATE_DOMAIN.test(hostname) || !allowedHosts.has(hostname)
    || url.username || url.password || url.port
    || path === "/" || /[%@?&#;=\\\s]/.test(path) || hasControlCharacter(path)
    || (PRIVATE_PATH.test(path)
      && !(hostname === "www.higheredjobs.com" && matchesPublicIdPath(path, "/details.cfm")))
    || (HIGH_ENTROPY_PATH.test(path)
      && !REVIEWED_LONG_POSTING_URLS.has(url.origin + url.pathname))
  ) {
    return null;
  }

  const publicId = Object.hasOwn(PUBLIC_ID_QUERY, hostname) ? PUBLIC_ID_QUERY[hostname] : undefined;
  const query = new URLSearchParams();
  for (const [key, value] of url.searchParams) {
    if (TRACKING_QUERY.test(key)) continue;
    if (
      !publicId || !matchesPublicIdPath(url.pathname, publicId.path)
      || key.toLowerCase() !== publicId.key.toLowerCase() || !/^\d{1,16}$/.test(value)
      || query.has(publicId.key)
    ) {
      return null;
    }
    query.set(publicId.key, value);
  }
  if (publicId && matchesPublicIdPath(url.pathname, publicId.path) && !query.has(publicId.key)) {
    return null;
  }
  url.search = query.toString();
  url.hash = "";
  return url.href;
}

function matchesPublicIdPath(path: string, suffix: string): boolean {
  return /^(?:\/(?:faculty|admin|executive|search))?\/details\.cfm$/i.test(path)
    && path.toLowerCase().endsWith(suffix);
}

export function scheduleJobSnapshot(sourceUrl: string | undefined): void {
  if (!sourceUrl) return;
  const access = process.env.WAYBACK_ACCESS_KEY?.trim();
  const secret = process.env.WAYBACK_SECRET_KEY?.trim();
  const allowedHosts = new Set(
    (process.env.WAYBACK_ALLOWED_HOSTS ?? "").split(",").map((host) => host.trim().toLowerCase()),
  );
  if (!access || !secret || !/^[\w-]+$/.test(access) || !/^[\w-]+$/.test(secret)) return;

  const url = publicArchiveUrl(sourceUrl, allowedHosts);
  if (!url) return;

  try {
    after(async () => {
      try {
        const response = await fetch(SAVE_PAGE_NOW, {
          method: "POST",
          redirect: "error",
          headers: {
            Accept: "application/json",
            Authorization: `LOW ${access}:${secret}`,
          },
          body: new URLSearchParams({ url, if_not_archived_within: "0" }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (!response.ok) {
          await response.body?.cancel();
          console.warn("Wayback snapshot request rejected", { status: response.status });
          return;
        }
        const result = await response.json() as { job_id?: unknown } | null;
        if (typeof result?.job_id !== "string" || !result.job_id) {
          console.warn("Wayback snapshot request returned no capture ID");
        }
      } catch {
        // Deliberately omit the URL, credentials, and provider response body.
        console.warn("Wayback snapshot request failed");
      }
    });
  } catch {
    // In contexts without a request lifecycle there is no safe background hook.
    console.warn("Wayback snapshot request could not be scheduled");
  }
}

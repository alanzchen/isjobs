import { getAppUrl } from "@/lib/app-url";

export function getJobPermalink(slug: string): string {
  return buildResourcePermalink("jobs", slug);
}

export function getSeasonPermalink(slug: string): string {
  return buildResourcePermalink("seasons", slug);
}

export function getSubmissionPermalink(): string {
  return buildResourcePermalink("dashboard", "submissions");
}

export function getTrackerApplicationPermalink(applicationId: string): string {
  return buildResourcePermalink("dashboard", "tracker", applicationId);
}

function buildResourcePermalink(...segments: string[]): string {
  return `${getAppUrl()}/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}

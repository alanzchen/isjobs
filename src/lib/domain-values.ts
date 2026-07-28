export const userRoles = ["member", "trusted_submitter", "moderator", "admin"] as const;
export type UserRole = (typeof userRoles)[number];

export const jobStatuses = ["pending", "published", "archived", "rejected"] as const;
export type JobStatus = (typeof jobStatuses)[number];

export const jobTypes = [
  "Assistant Professor",
  "Associate Professor",
  "Professor",
  "Post-doc",
  "Other",
  "Teaching Faculty",
] as const;
export type JobType = (typeof jobTypes)[number];

export const tenureTracks = ["tenure_track", "non_tenure_track", "unsure"] as const;
export type TenureTrack = (typeof tenureTracks)[number];

export const regions = [
  "Africa",
  "Asia",
  "Europe",
  "Middle East",
  "North America",
  "Oceania",
  "Other",
  "South America",
] as const;
export type Region = (typeof regions)[number];

export const applicationStatuses = [
  "saved",
  "preparing",
  "applied",
  "screening",
  "interview",
  "campus_visit",
  "offer",
  "accepted",
  "rejected",
  "withdrawn",
] as const;
export type ApplicationStatus = (typeof applicationStatuses)[number];

export const applicationPriorities = ["low", "medium", "high"] as const;
export type ApplicationPriority = (typeof applicationPriorities)[number];

export const trackerTitlePreferences = ["job", "university"] as const;
export type TrackerTitlePreference = (typeof trackerTitlePreferences)[number];

export const apiScopes = [
  "jobs:read",
  "jobs:write",
  "jobs:suggest",
  "jobs:edit",
  "tracker:read",
  "tracker:write",
] as const;
export type ApiScope = (typeof apiScopes)[number];

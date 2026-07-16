import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus, TrackerTitlePreference } from "@/lib/domain";

export type TrackerLaneId = "watch" | "submitted" | "interview" | "campus_visit" | "closed";

export type TrackerLane = {
  id: TrackerLaneId;
  title: string;
  description: string;
  statuses: ApplicationStatus[];
  defaultStatus?: ApplicationStatus;
};

export const terminalApplicationStatuses = ["accepted", "rejected", "withdrawn"] as const;

export const trackerLanes: TrackerLane[] = [
  {
    id: "watch",
    title: "Watch & Prepare",
    description: "Saved opportunities and materials in progress",
    statuses: ["saved", "preparing"],
    defaultStatus: "saved",
  },
  {
    id: "submitted",
    title: "Submitted",
    description: "Applications sent or under screen",
    statuses: ["applied", "screening"],
    defaultStatus: "applied",
  },
  {
    id: "interview",
    title: "Interview",
    description: "Active interview pipeline",
    statuses: ["interview", "offer"],
    defaultStatus: "interview",
  },
  {
    id: "campus_visit",
    title: "Campus Visit",
    description: "On-campus interview visits",
    statuses: ["campus_visit"],
    defaultStatus: "campus_visit",
  },
  {
    id: "closed",
    title: "Closed",
    description: "Final outcomes",
    statuses: ["accepted", "rejected", "withdrawn"],
  },
];

export function getLaneForApplicationStatus(status: ApplicationStatus): TrackerLane {
  const lane = trackerLanes.find((candidate) => candidate.statuses.includes(status));
  if (!lane) {
    throw new Error(`Unsupported application status: ${status}`);
  }
  return lane;
}

export function getDefaultStatusForLane(laneId: TrackerLaneId): ApplicationStatus | undefined {
  return trackerLanes.find((lane) => lane.id === laneId)?.defaultStatus;
}

export function requiresTerminalStatusChoice(laneId: TrackerLaneId): boolean {
  return laneId === "closed";
}

export function getApplicationTitle(application: ApplicationRecord): string {
  return application.job?.positionName || application.externalTitle || "Untitled opportunity";
}

export function getApplicationOrganization(application: ApplicationRecord): string {
  return application.job?.university || application.externalOrganization || "External opportunity";
}

export function getApplicationDisplayTitles(
  application: ApplicationRecord,
  preference: TrackerTitlePreference,
): { primaryTitle: string; secondaryTitle: string } {
  const jobTitle = getApplicationTitle(application);
  const organization = application.job?.university || application.externalOrganization;

  if (preference === "university" && organization) {
    return {
      primaryTitle: organization,
      secondaryTitle: jobTitle,
    };
  }

  return {
    primaryTitle: jobTitle,
    secondaryTitle: organization || "External opportunity",
  };
}

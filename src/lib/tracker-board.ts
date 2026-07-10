import type { ApplicationRecord } from "@/lib/db/types";
import type { ApplicationStatus } from "@/lib/domain";

export type TrackerLaneId = "watch" | "prepare" | "submitted" | "interview" | "closed";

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
    title: "Watch",
    description: "Saved opportunities",
    statuses: ["saved"],
    defaultStatus: "saved",
  },
  {
    id: "prepare",
    title: "Prepare",
    description: "Materials in progress",
    statuses: ["preparing"],
    defaultStatus: "preparing",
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
    statuses: ["interview", "campus_visit", "offer"],
    defaultStatus: "interview",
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

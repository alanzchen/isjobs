import { describe, expect, it } from "vitest";

import {
  getApplicationDisplayTitles,
  getDefaultStatusForLane,
  getLaneForApplicationStatus,
  requiresTerminalStatusChoice,
  trackerLanes,
} from "@/lib/tracker-board";
import type { ApplicationRecord } from "@/lib/db/types";

describe("tracker board lanes", () => {
  it("groups exact application statuses into workflow lanes", () => {
    expect(getLaneForApplicationStatus("saved").id).toBe("watch");
    expect(getLaneForApplicationStatus("preparing").id).toBe("watch");
    expect(getLaneForApplicationStatus("applied").id).toBe("submitted");
    expect(getLaneForApplicationStatus("screening").id).toBe("submitted");
    expect(getLaneForApplicationStatus("interview").id).toBe("interview");
    expect(getLaneForApplicationStatus("campus_visit").id).toBe("campus_visit");
    expect(getLaneForApplicationStatus("offer").id).toBe("interview");
    expect(getLaneForApplicationStatus("accepted").id).toBe("closed");
    expect(getLaneForApplicationStatus("rejected").id).toBe("closed");
    expect(getLaneForApplicationStatus("withdrawn").id).toBe("closed");
  });

  it("resolves default statuses for non-terminal drop targets", () => {
    expect(getDefaultStatusForLane("watch")).toBe("saved");
    expect(getDefaultStatusForLane("submitted")).toBe("applied");
    expect(getDefaultStatusForLane("interview")).toBe("interview");
    expect(getDefaultStatusForLane("campus_visit")).toBe("campus_visit");
    expect(getDefaultStatusForLane("closed")).toBeUndefined();
  });

  it("marks only the closed lane as requiring a terminal status choice", () => {
    expect(requiresTerminalStatusChoice("closed")).toBe(true);
    expect(requiresTerminalStatusChoice("interview")).toBe(false);
    expect(trackerLanes.map((lane) => lane.id)).toEqual([
      "watch",
      "submitted",
      "interview",
      "campus_visit",
      "closed",
    ]);
  });
});

describe("tracker display titles", () => {
  it("switches public applications between job-first and university-first display", () => {
    const application = makeApplication();

    expect(getApplicationDisplayTitles(application, "job")).toEqual({
      primaryTitle: "Assistant Professor in Information Systems",
      secondaryTitle: "University of Minnesota",
    });
    expect(getApplicationDisplayTitles(application, "university")).toEqual({
      primaryTitle: "University of Minnesota",
      secondaryTitle: "Assistant Professor in Information Systems",
    });
  });

  it("uses external organizations as the university-first equivalent", () => {
    const application = makeApplication({
      jobId: null,
      externalTitle: "Open Rank Faculty in AI",
      externalOrganization: "Private Tech Institute",
      job: null,
    });

    expect(getApplicationDisplayTitles(application, "university")).toEqual({
      primaryTitle: "Private Tech Institute",
      secondaryTitle: "Open Rank Faculty in AI",
    });
  });

  it("keeps the job title primary when an external organization is missing", () => {
    const application = makeApplication({
      jobId: null,
      externalTitle: "Open Rank Faculty in AI",
      externalOrganization: "",
      job: null,
    });

    expect(getApplicationDisplayTitles(application, "university")).toEqual({
      primaryTitle: "Open Rank Faculty in AI",
      secondaryTitle: "External opportunity",
    });
  });
});

function makeApplication(overrides: Partial<ApplicationRecord> = {}): ApplicationRecord {
  return {
    id: "application_1",
    userId: "user_1",
    jobId: "job_1",
    seasonSlug: "2026",
    seasonName: "2026-27 Job Market",
    externalTitle: "",
    externalOrganization: "",
    externalUrl: "",
    status: "saved",
    priority: "medium",
    deadline: "",
    notes: "",
    job: {
      slug: "assistant-professor-information-systems",
      positionName: "Assistant Professor in Information Systems",
      university: "University of Minnesota",
      region: "North America",
      status: "published",
    },
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

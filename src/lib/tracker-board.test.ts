import { describe, expect, it } from "vitest";

import {
  getDefaultStatusForLane,
  getLaneForApplicationStatus,
  requiresTerminalStatusChoice,
  trackerLanes,
} from "@/lib/tracker-board";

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

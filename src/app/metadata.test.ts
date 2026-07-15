import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/tracker-view", () => ({
  TrackerView: () => null,
}));

import { metadata as dashboardMetadata } from "@/app/dashboard/page";
import { metadata as docsMetadata } from "@/app/docs/page";
import { metadata as newJobMetadata } from "@/app/dashboard/jobs/new/page";
import { metadata as submissionsMetadata } from "@/app/dashboard/submissions/page";
import { metadata as trackerMetadata } from "@/app/dashboard/tracker/page";
import { metadata as moderationMetadata } from "@/app/moderation/jobs/page";
import { metadata as seasonsMetadata } from "@/app/seasons/page";

describe("route metadata", () => {
  it("gives primary routes distinct titles", () => {
    expect(seasonsMetadata.title).toBe("Seasons");
    expect(docsMetadata.title).toBe("How to use IS Jobs");
    expect(dashboardMetadata.title).toBe("Dashboard");
    expect(trackerMetadata.title).toBe("Tracker");
    expect(submissionsMetadata.title).toBe("Submissions");
    expect(newJobMetadata.title).toBe("Submit a job");
    expect(moderationMetadata.title).toBe("Job moderation");
  });
});

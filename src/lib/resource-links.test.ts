import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getJobPermalink,
  getSeasonPermalink,
  getSubmissionPermalink,
  getTrackerApplicationPermalink,
} from "@/lib/resource-links";

describe("canonical resource links", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://isjobs.example");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds absolute links and encodes each dynamic path segment", () => {
    expect(getJobPermalink("faculty role/2026")).toBe(
      "https://isjobs.example/jobs/faculty%20role%2F2026",
    );
    expect(getSeasonPermalink("2026/27")).toBe(
      "https://isjobs.example/seasons/2026%2F27",
    );
    expect(getTrackerApplicationPermalink("application/id with spaces")).toBe(
      "https://isjobs.example/dashboard/tracker/application%2Fid%20with%20spaces",
    );
  });

  it("builds the stable submissions management link", () => {
    expect(getSubmissionPermalink()).toBe(
      "https://isjobs.example/dashboard/submissions",
    );
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAgentMarkdown } from "@/lib/agent-content";
import {
  getPublicUniversityBySlug,
  listPublicUniversitiesPage,
  listPublicUniversityJobsPage,
} from "@/lib/public-data";
import type { PublicJobRecord } from "@/lib/public-records";
import type { UniversityProfileRecord } from "@/lib/university-records";

vi.mock("@/lib/public-data", () => ({
  getPublicPublishedJobBySlug: vi.fn(async () => undefined),
  getPublicSeasonBySlug: vi.fn(async () => undefined),
  getPublicUniversityBySlug: vi.fn(),
  listPublicSeasons: vi.fn(async () => []),
  listPublicUniversitiesPage: vi.fn(),
  listPublicUniversityJobsPage: vi.fn(),
}));

const university: UniversityProfileRecord = {
  slug: "example-university",
  name: "Example University",
  website: "https://example.test",
  region: "North America",
  researchClassification: {
    scheme: "carnegie_research",
    editionYear: 2025,
    code: "-2",
    label: "No research designation",
    sourceName: "Carnegie Classifications",
    sourceUrl: "https://example.test/carnegie-data",
    publishedOn: "2025-02-13",
    retrievedOn: "2026-08-29",
    license: "CC BY-NC-SA 4.0",
  },
  institutionalClassification: null,
  publishedSeasonCount: 2,
  publishedJobCount: 1,
  updatedAt: "2026-08-20T00:00:00.000Z",
};

const job: PublicJobRecord = {
  id: "job_1",
  slug: "synthetic-job",
  positionName: "Assistant Professor",
  university: university.name,
  universityId: "university_1",
  schoolDepartment: "Information Systems",
  url: "https://example.test/jobs/1",
  applicationUrl: "",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "2026-10-01",
  deadlineIsPriority: false,
  postedOn: "2026-07-01",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  createdAt: "2026-07-02T00:00:00.000Z",
  updatedAt: "2026-07-02T00:00:00.000Z",
};

describe("university Markdown representations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listPublicUniversitiesPage).mockResolvedValue({
      universities: [university],
      totalCount: 1,
    });
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue(university);
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValue({
      jobs: [job],
      totalCount: 1,
    });
  });

  it("renders a linkable university directory without conflating classifications", async () => {
    const document = await getAgentMarkdown("/universities");

    expect(document.status).toBe(200);
    expect(document.canonicalPath).toBe("/universities");
    expect(document.body).toContain("# IS Jobs universities");
    expect(document.body).toContain(
      "[Example University](https://isjobs.xyz/universities/example-university)",
    );
    expect(document.body).toContain("No research designation");
    expect(document.body).toContain("does not imply that a university is teaching-only");
    expect(listPublicUniversitiesPage).toHaveBeenCalledWith({
      q: "",
      research: null,
      page: 1,
    });
  });

  it("renders a sourced cross-season university profile", async () => {
    const document = await getAgentMarkdown("/universities/example-university");

    expect(document.status).toBe(200);
    expect(document.body).toContain("# Example University");
    expect(document.body).toContain("- Region: North America");
    expect(document.body).not.toContain("- Location:");
    expect(document.body).toContain("### Research Activity Designation");
    expect(document.body).toContain("Classification: No research designation");
    expect(document.body).toContain("### Institutional Classification");
    expect(document.body).toContain("Carnegie classification not available");
    expect(document.body).toContain("License: CC BY-NC-SA 4.0");
    expect(document.body).toContain(
      "[Assistant Professor](https://isjobs.xyz/jobs/synthetic-job)",
    );
    expect(listPublicUniversityJobsPage).toHaveBeenCalledWith(
      "example-university",
      1,
    );
  });

  it("returns Markdown 404 for a non-public university", async () => {
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue(undefined);
    vi.mocked(listPublicUniversityJobsPage).mockResolvedValue(undefined);

    const document = await getAgentMarkdown("/universities/missing");

    expect(document.status).toBe(404);
    expect(document.body).toContain("# 404: Page not found");
  });

  it("renders unsafe or incomplete provenance as plain text without placeholder links", async () => {
    vi.mocked(getPublicUniversityBySlug).mockResolvedValue({
      ...university,
      website: "javascript:alert(1)",
      researchClassification: {
        ...university.researchClassification!,
        sourceUrl: "data:text/html,unsafe",
        publishedOn: "",
        retrievedOn: "",
        license: "",
      },
    });

    const document = await getAgentMarkdown("/universities/example-university");

    expect(document.body).toContain("Source: Carnegie Classifications");
    expect(document.body).not.toContain("[University website]");
    expect(document.body).not.toContain("](#)");
    expect(document.body).not.toContain("Published:");
    expect(document.body).not.toContain("Retrieved:");
    expect(document.body).not.toContain("License:");
  });
});

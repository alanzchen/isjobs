import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/seasons/[year]/jobs/route";
import * as queries from "@/lib/db/queries";
import type { SeasonRecord } from "@/lib/db/types";
import type { PublicJobRecord } from "@/lib/public-records";

const season: SeasonRecord = {
  id: "season_2026",
  slug: "2026",
  name: "2026 Job Market",
  startsOn: "2026-06-01",
  endsOn: "2027-05-31",
  description: "",
  archiveNote: "",
  maintainers: [],
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
};

const jobs = Array.from({ length: 620 }, (_, index): PublicJobRecord => ({
  id: `job_${index + 1}`,
  slug: `job-${index + 1}`,
  positionName: "Assistant Professor",
  university: "Example University",
  universityId: "university_1",
  schoolDepartment: "Information Systems",
  url: "https://example.edu/jobs",
  applicationUrl: "https://apply.example.edu/jobs",
  type: ["Assistant Professor"],
  tenureTrack: "tenure_track",
  deadline: "",
  deadlineIsPriority: false,
  postedOn: "2026-06-15",
  region: "North America",
  seasonSlug: "2026",
  seasonName: "2026 Job Market",
  createdAt: "2026-05-01T00:00:00.000Z",
  updatedAt: "2026-05-01T00:00:00.000Z",
}));

vi.mock("@/lib/db/queries", () => ({
  getSeasonBySlug: vi.fn(async () => season),
  listPublishedJobsForSeason: vi.fn(async () => jobs),
  maximumPublicJobLimit: 1000,
}));

describe("GET /api/seasons/[year]/jobs", () => {
  beforeEach(() => {
    vi.mocked(queries.getSeasonBySlug).mockResolvedValue(season);
    vi.mocked(queries.listPublishedJobsForSeason).mockResolvedValue(jobs);
    vi.clearAllMocks();
  });

  it("returns all 620 jobs with an explicit maximum limit", async () => {
    const response = await GET(new Request("https://example.com/api/seasons/2026/jobs"), {
      params: Promise.resolve({ year: "2026" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("vercel-cache-tag")).toBe("public-jobs,public-seasons");
    const body = await response.json();
    expect(body.count).toBe(620);
    expect(body.jobs).toHaveLength(620);
    expect(queries.listPublishedJobsForSeason).toHaveBeenCalledWith("2026", { limit: 1000 });
  });

  it("returns 404 for an unknown season", async () => {
    vi.mocked(queries.getSeasonBySlug).mockResolvedValue(undefined);

    const response = await GET(new Request("https://example.com/api/seasons/missing/jobs"), {
      params: Promise.resolve({ year: "missing" }),
    });

    expect(response.status).toBe(404);
    expect(queries.listPublishedJobsForSeason).not.toHaveBeenCalled();
  });
});

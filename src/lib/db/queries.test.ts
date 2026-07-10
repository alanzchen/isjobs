import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  lastQuery: "",
  values: [] as unknown[],
  rows: [
    {
      id: "job_1",
      slug: "assistant-professor-information-systems",
      position_name: "Assistant Professor in Information Systems",
      university: "University of Minnesota",
      university_id: "university_1",
      university_name: "University of Minnesota",
      school_department: "Carlson School of Management",
      url: "https://example.edu/jobs/1",
      canonical_url: "https://example.edu/jobs/1",
      job_types: ["Assistant Professor"],
      tenure_track: "tenure_track",
      deadline: "2026-10-01",
      region: "North America",
      university_region: "North America",
      status: "published",
      source: "seed",
      season_id: "season_2026",
      season_slug: "2026",
      season_name: "2026 Job Market",
      submitted_by: null,
      submitter_anonymous: false,
      approved_by: null,
      approved_at: null,
      created_at: "2026-05-01T00:00:00.000Z",
      updated_at: "2026-05-01T00:00:00.000Z",
    },
  ],
}));

vi.mock("@/lib/db/client", () => ({
  hasDatabaseUrl: () => true,
  getSql: () => {
    return (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.lastQuery = strings.join("$");
      db.values = values;
      return Promise.resolve(db.rows);
    };
  },
}));

describe("db queries", () => {
  beforeEach(() => {
    db.lastQuery = "";
    db.values = [];
  });

  it("qualifies the job slug lookup when joined tables also expose slugs", async () => {
    const { getJobBySlug } = await import("@/lib/db/queries");

    const job = await getJobBySlug("assistant-professor-information-systems");

    expect(job?.slug).toBe("assistant-professor-information-systems");
    expect(db.values).toEqual(["assistant-professor-information-systems"]);
    expect(db.lastQuery).toContain("where jobs.slug =");
    expect(db.lastQuery).not.toContain("where slug =");
  });
});

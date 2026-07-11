import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  beginCalls: 0,
  calls: [] as Array<{ query: string; values: unknown[]; transaction: boolean }>,
  inTransaction: false,
  rowQueue: [] as Array<Array<Record<string, unknown>>>,
}));

vi.mock("@/lib/db/client", () => ({
  hasDatabaseUrl: () => true,
  shouldUseSampleData: () => false,
  getSql: () => {
    const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      db.calls.push({ query: strings.join("$"), values, transaction: db.inTransaction });
      return db.rowQueue.shift() ?? [];
    };
    sql.begin = async (callback: (transaction: typeof sql) => Promise<unknown>) => {
      db.beginCalls += 1;
      db.inTransaction = true;
      try {
        return await callback(sql);
      } finally {
        db.inTransaction = false;
      }
    };
    return sql;
  },
}));

describe("db queries", () => {
  beforeEach(() => {
    db.beginCalls = 0;
    db.calls = [];
    db.inTransaction = false;
    db.rowQueue = [];
  });

  it("qualifies and publication-scopes the public job slug lookup", async () => {
    db.rowQueue = [[makeJobRow()]];
    const { getPublishedJobBySlug } = await import("@/lib/db/queries");

    const job = await getPublishedJobBySlug("assistant-professor-information-systems");

    expect(job?.slug).toBe("assistant-professor-information-systems");
    expect(db.calls[0].values).toEqual(["assistant-professor-information-systems"]);
    expect(db.calls[0].query).toContain("where jobs.slug =");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).not.toContain("where slug =");
  });

  it("pushes public filters and a bounded limit into SQL", async () => {
    db.rowQueue = [[]];
    const { listPublishedJobs } = await import("@/lib/db/queries");

    await listPublishedJobs({
      seasonSlug: "2026",
      q: "information systems",
      types: ["Assistant Professor"],
      regions: ["North America"],
      limit: 25,
    });

    const call = db.calls[0];
    expect(call.query).toContain("seasons.slug =");
    expect(call.query).toContain("to_tsvector");
    expect(call.query).toContain("jobs.job_types &&");
    expect(call.query).toContain("coalesce(universities.region, jobs.region) = any");
    expect(call.query).toContain("limit");
    expect(call.values).toContain(25);
  });

  it("loads existing job identities only for the candidate season", async () => {
    db.rowQueue = [[makeJobRow({ season_id: "season_2026" })]];
    const { getExistingJobIdentities } = await import("@/lib/db/queries");

    await expect(getExistingJobIdentities("season_2026")).resolves.toEqual([
      {
        id: "job_1",
        seasonId: "season_2026",
        positionName: "Assistant Professor in Information Systems",
        university: "University of Minnesota",
        schoolDepartment: "Carlson School of Management",
        url: "https://example.edu/jobs/1",
      },
    ]);

    expect(db.calls[0].query).toContain("jobs.season_id is not distinct from");
    expect(db.calls[0].query).not.toContain("5000");
    expect(db.calls[0].values).toContain("season_2026");
  });

  it("authorizes a season grant against the target job inside the moderation transaction", async () => {
    db.rowQueue = [[{ id: "job_1", season_id: "season_1", status: "published" }], []];
    const { moderateJob } = await import("@/lib/db/queries");

    await moderateJob({
      action: "approve",
      actor: makeUser({ role: "member" }),
      jobId: "job_1",
    });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(2);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("season_moderators");
    expect(db.calls[0].query).toContain("season_moderators.season_id = jobs.season_id");
    expect(db.calls[1].query).toContain("insert into audit_log");
  });

  it("writes no audit entry when moderation is unauthorized or stale", async () => {
    db.rowQueue = [[]];
    const { moderateJob } = await import("@/lib/db/queries");

    await expect(
      moderateJob({ action: "approve", actor: makeUser({ role: "member" }), jobId: "job_1" }),
    ).rejects.toThrow("Unable to moderate this job");

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(1);
  });

  it("updates application state and history in one transaction", async () => {
    db.rowQueue = [
      [makeApplicationRow({ status: "applied" })],
      [makeApplicationRow({ status: "interview" })],
      [],
      [],
    ];
    const { moveApplicationStatus } = await import("@/lib/db/queries");

    await moveApplicationStatus({
      applicationId: "app_1",
      userId: "user_1",
      requestedStatus: "interview",
    });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(4);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[1].query).toContain("and status =");
    expect(db.calls[2].query).toContain("insert into application_events");
    expect(db.calls[3].query).toContain("insert into audit_log");
  });

  it("writes no history after a concurrent application status change", async () => {
    db.rowQueue = [[makeApplicationRow({ status: "applied" })], []];
    const { moveApplicationStatus } = await import("@/lib/db/queries");

    await expect(
      moveApplicationStatus({
        applicationId: "app_1",
        userId: "user_1",
        requestedStatus: "interview",
      }),
    ).rejects.toThrow("Application changed before this update completed");

    expect(db.calls).toHaveLength(2);
  });

  it("atomically consumes a fixed-window authentication rate limit", async () => {
    db.rowQueue = [[{ allowed: false }]];
    const { consumeAuthRateLimit } = await import("@/lib/db/queries");

    await expect(
      consumeAuthRateLimit({ key: "auth:account:digest", limit: 5, windowSeconds: 900 }),
    ).resolves.toBe(false);

    expect(db.calls[0].query).toContain("insert into auth_rate_limits");
    expect(db.calls[0].query).toContain("on conflict (rate_key) do update");
    expect(db.calls[0].query).toContain("returning attempt_count <=");
  });
});

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user_1",
    name: "Season Moderator",
    email: "moderator@example.edu",
    role: "member" as const,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeJobRow(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

function makeApplicationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "app_1",
    user_id: "user_1",
    job_id: null,
    external_title: "Assistant Professor",
    external_organization: "Example University",
    external_url: "https://example.edu/job",
    status: "saved",
    priority: "medium",
    deadline: "2026-10-01",
    notes: "",
    created_at: "2026-05-01T00:00:00.000Z",
    updated_at: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { JobSort } from "@/lib/job-sort";
import type { JobSubmissionResult } from "@/lib/workflows";

type MockRows = Array<Record<string, unknown>>;
type MockPendingQuery = Promise<MockRows> & {
  __mockSqlQuery: true;
  strings: TemplateStringsArray;
  values: unknown[];
};
type MockSql = {
  (strings: TemplateStringsArray, ...values: unknown[]): MockPendingQuery;
  begin(callback: (transaction: MockSql) => Promise<unknown>): Promise<unknown>;
};

const db = vi.hoisted(() => ({
  beginCalls: 0,
  calls: [] as Array<{ query: string; values: unknown[]; transaction: boolean }>,
  deadlineCalls: [] as string[],
  freshTransactionCalls: [] as string[],
  rowQueue: [] as Array<Array<Record<string, unknown>> | Error>,
  useSampleData: false,
}));

vi.mock("@/lib/db/client", () => {
  const renderQuery = (
    strings: TemplateStringsArray,
    values: unknown[],
  ): { query: string; values: unknown[] } => {
    let query = strings[0] ?? "";
    const flattenedValues: unknown[] = [];

    values.forEach((value, index) => {
      if (
        typeof value === "object"
        && value !== null
        && "__mockSqlQuery" in value
        && value.__mockSqlQuery === true
      ) {
        const nested = renderQuery(
          (value as MockPendingQuery).strings,
          (value as MockPendingQuery).values,
        );
        query += nested.query;
        flattenedValues.push(...nested.values);
      } else {
        query += "$";
        flattenedValues.push(value);
      }
      query += strings[index + 1] ?? "";
    });

    return { query, values: flattenedValues };
  };

  const makeSql = (transaction: boolean): MockSql => {
    const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
      let execution: Promise<MockRows> | undefined;
      const pendingQuery = {
        __mockSqlQuery: true as const,
        strings,
        values,
        then(
          onfulfilled?: ((rows: MockRows) => unknown) | null,
          onrejected?: ((reason: unknown) => unknown) | null,
        ) {
          execution ??= Promise.resolve().then(() => {
            const rendered = renderQuery(strings, values);
            db.calls.push({ ...rendered, transaction });
            const result = db.rowQueue.shift() ?? [];
            if (result instanceof Error) {
              throw result;
            }
            return result;
          });
          return execution.then(onfulfilled ?? undefined, onrejected ?? undefined);
        },
      } as unknown as MockPendingQuery;
      return pendingQuery;
    }) as MockSql;
    sql.begin = async (callback: (transaction: MockSql) => Promise<unknown>) => {
      db.beginCalls += 1;
      return callback(makeSql(true));
    };
    return sql;
  };

  const getSql = () => makeSql(false);
  return {
    executeQueryWithDeadline: (
      operation: string,
      createQuery: (sql: MockSql) => PromiseLike<MockRows>,
    ) => {
      db.deadlineCalls.push(operation);
      return createQuery(getSql());
    },
    hasDatabaseUrl: () => true,
    shouldUseSampleData: () => db.useSampleData,
    getSql,
    withFreshTransaction: (
      operation: string,
      callback: (transaction: MockSql) => Promise<unknown>,
    ) => {
      db.freshTransactionCalls.push(operation);
      db.beginCalls += 1;
      return callback(makeSql(true));
    },
  };
});

describe("db queries", () => {
  beforeEach(() => {
    db.beginCalls = 0;
    db.calls = [];
    db.deadlineCalls = [];
    db.freshTransactionCalls = [];
    db.rowQueue = [];
    db.useSampleData = false;
  });

  it("rejects a noncanonical season lookup before reading storage", async () => {
    const { getSeasonBySlug } = await import("@/lib/db/queries");

    await expect(getSeasonBySlug("2026-27")).resolves.toBeUndefined();
    expect(db.calls).toHaveLength(0);
  });

  it("lists season moderators and global moderators with season activity in one query", async () => {
    db.rowQueue = [[{ name: "Maya Chen" }, { name: "Zoe Patel" }]];
    const { listSeasonModeratorNames } = await import("@/lib/db/queries");

    await expect(listSeasonModeratorNames("2026")).resolves.toEqual([
      "Maya Chen",
      "Zoe Patel",
    ]);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("from season_moderators");
    expect(db.calls[0].query).toContain("actor.role = 'moderator'");
    expect(db.calls[0].query).toContain("join jobs");
    expect(db.calls[0].query).toContain("join audit_log");
    expect(db.calls[0].query).toContain("audit_log.action = any");
    expect(db.calls[0].values).toContain("2026");
    expect(db.calls[0].values).toContainEqual(expect.arrayContaining([
      "job.approved",
      "job.archived",
      "job.rejected",
      "job.reopened",
      "job.republished",
      "job.updated",
    ]));
    expect(db.deadlineCalls).toEqual(["public.season-moderators"]);
  });

  it("rejects a noncanonical season moderator lookup before reading storage", async () => {
    const { listSeasonModeratorNames } = await import("@/lib/db/queries");

    await expect(listSeasonModeratorNames("2026-27")).resolves.toEqual([]);
    expect(db.calls).toHaveLength(0);
  });

  it("derives season display names from the canonical slug", async () => {
    db.rowQueue = [
      [
        {
          id: "season_2026",
          slug: "2026",
          name: "Stored label",
          starts_on: "2026-06-01",
          ends_on: "2027-05-31",
          description: "",
          archive_note: "",
          maintainers: [
            {
              id: "maintainer_1",
              season_id: "season_2026",
              name: "Maya Chen",
              affiliation: "Example University",
              url: "https://example.edu/people/maya",
              display_order: 10,
              user_id: null,
            },
          ],
          created_at: "2026-05-01T00:00:00.000Z",
          updated_at: "2026-05-01T00:00:00.000Z",
        },
      ],
    ];
    const { getJobById, listPublishedJobs, listSeasons } = await import("@/lib/db/queries");

    await expect(listSeasons()).resolves.toMatchObject([
      {
        slug: "2026",
        name: "2026-27 Job Market",
        maintainers: [{ id: "maintainer_1", name: "Maya Chen" }],
      },
    ]);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("jsonb_agg");
    expect(db.calls[0].query).toContain("from season_maintainers");
    expect(db.deadlineCalls).toEqual(["public.seasons"]);

    db.rowQueue = [[makeJobRow({ season_name: "Stored label" })]];
    await expect(listPublishedJobs()).resolves.toMatchObject([
      { seasonSlug: "2026", seasonName: "2026-27 Job Market" },
    ]);

    db.rowQueue = [[makeJobRow({ season_name: "Stored label" })]];
    await expect(getJobById("job_1")).resolves.toMatchObject({
      seasonSlug: "2026",
      seasonName: "2026-27 Job Market",
    });
  });

  it("fails fast if storage violates the canonical season slug invariant", async () => {
    db.rowQueue = [
      [
        {
          id: "season_legacy",
          slug: "2026-27",
          name: "Legacy 2026-27 Job Market",
          starts_on: "2026-06-01",
          ends_on: "2027-05-31",
          description: "",
          archive_note: "",
          maintainers: [],
          created_at: "2026-05-01T00:00:00.000Z",
          updated_at: "2026-05-01T00:00:00.000Z",
        },
      ],
    ];
    const { getJobById, listPublishedJobs, listSeasons } = await import("@/lib/db/queries");

    await expect(listSeasons()).rejects.toThrow("Season slug must be exactly four digits");

    db.rowQueue = [
      [
        makeJobRow({
          season_slug: "2026-27",
          season_name: "Legacy 2026-27 Job Market",
        }),
      ],
    ];
    await expect(listPublishedJobs()).rejects.toThrow(
      "Season slug must be exactly four digits",
    );

    db.rowQueue = [
      [
        makeJobRow({
          season_slug: "2026-27",
          season_name: "Legacy 2026-27 Job Market",
        }),
      ],
    ];
    await expect(getJobById("job_1")).rejects.toThrow(
      "Season slug must be exactly four digits",
    );
  });

  it("qualifies and publication-scopes the public job slug lookup", async () => {
    db.rowQueue = [[makeJobRow({
      edit_history: [
        {
          kind: "published",
          editedAt: "2026-05-01T00:00:00.000Z",
          changes: [],
        },
        {
          kind: "updated",
          editedAt: "2026-05-02T00:00:00.000Z",
          changes: [
            {
              field: "deadline",
              previousValue: "2026-09-15",
              newValue: "2026-10-01",
            },
            {
              field: "deadlineIsPriority",
              previousValue: false,
              newValue: true,
            },
            {
              field: "submittedBy",
              previousValue: null,
              newValue: "private-user-id",
            },
            {
              field: "url",
              previousValue: { private: "metadata" },
              newValue: "https://example.edu/jobs/1",
            },
          ],
        },
      ],
    })]];
    const { getPublishedJobBySlug } = await import("@/lib/db/queries");

    const job = await getPublishedJobBySlug("assistant-professor-information-systems");

    expect(job?.slug).toBe("assistant-professor-information-systems");
    expect(job).toMatchObject({
      applicationUrl: "https://apply.example.edu/jobs/1",
      postedOn: "2026-07-15",
      createdAt: "2026-05-01T00:00:00.000Z",
    });
    expect(job?.editHistory).toEqual([
      {
        kind: "published",
        editedAt: "2026-05-01T00:00:00.000Z",
        changes: [],
      },
      {
        kind: "updated",
        editedAt: "2026-05-02T00:00:00.000Z",
        changes: [
          {
            field: "deadline",
            previousValue: "2026-09-15",
            newValue: "2026-10-01",
          },
          {
            field: "deadlineIsPriority",
            previousValue: false,
            newValue: true,
          },
        ],
      },
    ]);
    expect(db.calls[0].values).toEqual(["assistant-professor-information-systems"]);
    expect(db.calls[0].query).toContain("where jobs.slug =");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).toContain("left join users as submitters");
    expect(db.calls[0].query).toContain("jobs.submitter_anonymous");
    expect(db.calls[0].query).toContain("submitter_name");
    expect(db.calls[0].query).toContain("jobs.posted_on");
    expect(db.calls[0].query).toContain("from job_edit_history");
    expect(db.calls[0].query).toContain(
      "order by job_edit_history.edited_at, job_edit_history.id",
    );
    expect(db.calls[0].query).not.toContain("actor_id");
    expect(db.calls[0].query).not.toContain("where slug =");
    expect(db.deadlineCalls).toEqual(["public.job-detail"]);
  });

  it("maps a missing original posting date to an empty date value", async () => {
    db.rowQueue = [[makeJobRow({ posted_on: null })]];
    const { getJobById } = await import("@/lib/db/queries");

    await expect(getJobById("job_1")).resolves.toMatchObject({
      postedOn: "",
      createdAt: "2026-05-01T00:00:00.000Z",
    });
    expect(db.deadlineCalls).toEqual(["jobs.submission-detail"]);
  });

  it("pushes public filters and a bounded limit into SQL", async () => {
    db.rowQueue = [[]];
    const { listPublishedJobs } = await import("@/lib/db/queries");

    await listPublishedJobs({
      seasonSlug: "2026",
      q: "information systems",
      types: ["Assistant Professor"],
      regions: ["North America"],
      tenureTracks: ["tenure_track"],
      researchClassifications: ["r1", "unavailable"],
      limit: 25,
      offset: 75,
    });

    const call = db.calls[0];
    expect(call.query).toContain("seasons.slug =");
    expect(call.query).toContain("to_tsvector");
    for (let index = 1; index <= 6; index += 1) {
      expect(call.query).toContain(`coalesce(jobs.job_types[${index}], '')`);
    }
    expect(call.query).not.toContain("array_to_string");
    expect(extractRuntimeSearchExpression(call.query)).not.toContain("seasons.name");
    expect(call.query).toContain("jobs.job_types &&");
    expect(call.query).toContain("coalesce(universities.region, jobs.region) = any");
    expect(call.query).toContain("jobs.tenure_track = any");
    expect(call.query).toContain("left join lateral");
    expect(call.query).toContain("classification_scheme = 'carnegie_research'");
    expect(call.query).toContain("latest_research_classification.classification_code");
    expect(call.query).toContain("edition_year desc");
    expect(call.query).toContain("updated_at desc");
    expect(call.values).toContainEqual(["R1", "unavailable"]);
    expect(call.query).toContain("limit");
    expect(call.query).toContain(
      "order by jobs.deadline asc nulls last, jobs.created_at desc, jobs.id asc",
    );
    expect(call.query).toContain("offset");
    expect(call.query).not.toContain("jobs.*");
    expect(call.query).toContain("jobs.posted_on");
    expect(call.values.slice(-2)).toEqual([25, 75]);
    expect(db.deadlineCalls).toEqual(["public.jobs"]);
  });

  it("pages a filtered season query and returns the total match count", async () => {
    db.rowQueue = [[makeJobRow({ total_count: 620 })]];
    const { listPublishedJobsPageForSeason } = await import("@/lib/db/queries");

    await expect(
      listPublishedJobsPageForSeason(
        "2023",
        {
          q: "information systems",
          types: ["Assistant Professor"],
          regions: ["Europe"],
          tenureTracks: ["non_tenure_track"],
          researchClassifications: ["r2"],
        },
        2,
      ),
    ).resolves.toMatchObject({ totalCount: 620, jobs: [{ id: "job_1" }] });

    expect(db.calls).toHaveLength(1);
    const call = db.calls[0];
    expect(call.query).toContain("count(*) over ()");
    for (let index = 1; index <= 6; index += 1) {
      expect(call.query).toContain(`coalesce(jobs.job_types[${index}], '')`);
    }
    expect(call.query).not.toContain("array_to_string");
    expect(call.query).toContain("jobs.tenure_track = any");
    expect(call.query).toContain("latest_research_classification.classification_code");
    expect(call.values).toContainEqual(["R2"]);
    expect(extractRuntimeSearchExpression(call.query)).not.toContain("seasons.name");
    expect(call.query).toContain(
      "order by jobs.deadline asc nulls last, jobs.created_at desc, jobs.id asc",
    );
    expect(call.query).toContain("limit");
    expect(call.query).toContain("offset");
    expect(call.query).not.toContain("jobs.*");
    expect(call.query).toContain("jobs.posted_on");
    expect(call.values.slice(-2)).toEqual([50, 50]);
    expect(db.deadlineCalls).toEqual(["public.jobs-page"]);
  });

  it("preserves the total count when a requested season page is out of range", async () => {
    db.rowQueue = [[], [{ total_count: 73 }]];
    const { listPublishedJobsPageForSeason } = await import("@/lib/db/queries");

    await expect(
      listPublishedJobsPageForSeason(
        "2026",
        { regions: ["Europe"], researchClassifications: ["unavailable"] },
        3,
      ),
    ).resolves.toEqual({ totalCount: 73, jobs: [] });

    expect(db.calls).toHaveLength(2);
    expect(db.calls[0].query).toContain("count(*) over ()");
    expect(db.calls[1].query).toContain("select count(*)::integer as total_count");
    expect(db.calls[1].query).not.toContain("left join users as submitters");
    expect(db.calls[0].query).toContain("latest_research_classification");
    expect(db.calls[1].query).toContain("latest_research_classification");
    expect(db.calls[0].values).toContainEqual(["Europe"]);
    expect(db.calls[1].values).toContainEqual(["Europe"]);
    expect(db.calls[0].values).toContainEqual(["unavailable"]);
    expect(db.calls[1].values).toContainEqual(["unavailable"]);
    expect(db.deadlineCalls).toEqual(["public.jobs-page", "public.jobs-page-count"]);
  });

  it("keeps the runtime full-text expression identical to the GIN index expression", async () => {
    db.rowQueue = [[]];
    const { listPublishedJobs } = await import("@/lib/db/queries");
    await listPublishedJobs({ q: "teaching faculty" });

    const migration = await readFile(
      path.join(
        process.cwd(),
        "src/lib/db/migrations/0007_jobs_search_index.sql",
      ),
      "utf8",
    );
    const runtimeExpression = normalizeSearchExpression(
      extractRuntimeSearchExpression(db.calls[0].query).replaceAll("jobs.", ""),
    );
    const indexedExpression = normalizeSearchExpression(
      extractIndexedSearchExpression(migration),
    );

    expect(runtimeExpression).toBe(indexedExpression);
    expect(db.calls[0].query).not.toContain("latest_research_classification");
  });

  it("preserves published-job read access for credentials issued before jobs:read", async () => {
    const migration = await readFile(
      path.join(process.cwd(), "src/lib/db/migrations/0006_api_read_scope.sql"),
      "utf8",
    );

    for (const table of [
      "api_tokens",
      "oauth_authorization_codes",
      "oauth_refresh_tokens",
    ]) {
      expect(migration).toContain(`update ${table}\nset scopes = array_append(scopes, 'jobs:read')`);
    }
  });

  it("adds indexes aligned with the public, tracker, autocomplete, and foreign-key hot paths", async () => {
    const migration = await readFile(
      path.join(process.cwd(), "src/lib/db/migrations/0009_query_performance.sql"),
      "utf8",
    );

    expect(migration).toContain("create extension if not exists pg_trgm");
    expect(migration).toContain("set local search_path = public, extensions");
    expect(migration).toContain("jobs_published_season_order_idx");
    expect(migration).toContain("where status = 'published'");
    expect(migration).toContain("jobs_moderation_created_idx");
    expect(migration).toContain("applications_user_created_idx");
    expect(migration).toContain("application_events_application_occurred_id_idx");
    expect(migration).toContain("universities_autocomplete_trgm_idx");
    expect(migration).toContain("gin_trgm_ops");
    expect(migration).toContain("sessions_expires_idx");
    expect(migration).toContain("applications_job_idx");
    expect(migration).toContain("oauth_refresh_tokens_user_idx");
    const normalizedMigration = migration.replace(/\s+/g, " ");
    expect(normalizedMigration).toContain("on jobs (created_at desc, id desc)");
    expect(normalizedMigration).toContain(
      "on jobs (submitted_by, created_at desc, id desc)",
    );
    expect(normalizedMigration).toContain(
      "on applications (user_id, created_at desc, id desc)",
    );
    expect(normalizedMigration).toContain(
      "on application_events (application_id, occurred_at desc, id desc)",
    );
  });

  it("counts filtered sample jobs before slicing without querying SQL", async () => {
    db.useSampleData = true;
    const { listPublishedJobsPageForSeason } = await import("@/lib/db/queries");

    await expect(
      listPublishedJobsPageForSeason("2026", { regions: ["Europe"] }, 1),
    ).resolves.toMatchObject({ totalCount: 1, jobs: [{ id: "sample_3" }] });
    expect(db.calls).toEqual([]);
  });

  it.each([
    ["r1", "sample_1"],
    ["r2", "sample_2"],
    ["none", "sample_5"],
    ["unavailable", "sample_3"],
  ] as const)("filters sample jobs by %s research data", async (research, jobId) => {
    db.useSampleData = true;
    const { listPublishedJobsPageForSeason } = await import("@/lib/db/queries");

    await expect(listPublishedJobsPageForSeason(
      "2026",
      { researchClassifications: [research] },
      1,
    )).resolves.toMatchObject({ totalCount: 1, jobs: [{ id: jobId }] });
    expect(db.calls).toEqual([]);
  });

  it("sorts sample jobs before applying the requested slice", async () => {
    db.useSampleData = true;
    const { listPublishedJobs } = await import("@/lib/db/queries");

    await expect(
      listPublishedJobs({
        sort: { key: "posted", direction: "desc" },
        limit: 1,
      }),
    ).resolves.toMatchObject([{ id: "sample_3" }]);
    expect(db.calls).toEqual([]);
  });

  it("orders university autocomplete by deterministic search relevance", async () => {
    db.rowQueue = [[makeUniversityRow({ matched_alias: "UMN" })]];
    const { listUniversityOptions } = await import("@/lib/db/queries");

    await expect(listUniversityOptions("Minn")).resolves.toEqual([
      expect.objectContaining({
        id: "university_1",
        name: "University of Minnesota",
        matchedAlias: "UMN",
      }),
    ]);

    const call = db.calls[0];
    expect(call.query).toContain("left join lateral");
    expect(call.query).toContain("case");
    expect(call.query).toContain("lower(universities.name)");
    expect(call.query).toContain("order by match_rank, lower(universities.name)");
    expect(call.query).toContain("limit 20");
    expect(call.values).toContain("Minn");
    expect(call.values).toContain("Minn%");
    expect(call.values).toContain("%Minn%");
    expect(db.deadlineCalls).toEqual(["public.university-options"]);
  });

  it("bounds canonical university lookups with a named deadline", async () => {
    db.rowQueue = [[makeUniversityRow()]];
    const { findUniversityByNameOrAlias } = await import("@/lib/db/queries");

    await expect(findUniversityByNameOrAlias("UMN")).resolves.toEqual(
      expect.objectContaining({
        id: "university_1",
        name: "University of Minnesota",
      }),
    );

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("left join university_aliases");
    expect(db.deadlineCalls).toEqual(["public.university-lookup"]);
  });

  it("bounds submission university lookups with a named deadline", async () => {
    db.rowQueue = [[makeUniversityRow()]];
    const { getUniversityById } = await import("@/lib/db/queries");

    await expect(getUniversityById("university_1")).resolves.toEqual(
      expect.objectContaining({
        id: "university_1",
        name: "University of Minnesota",
      }),
    );

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("where id =");
    expect(db.deadlineCalls).toEqual(["jobs.submission-university"]);
  });

  it("lists only job-bearing universities with classification and count metadata", async () => {
    db.rowQueue = [[makeUniversityDirectoryRow({
      research_code: "-2",
      research_label: "No research designation",
      total_count: 73,
    })]];
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await expect(listUniversitiesPage({
      q: "Carlson",
      research: "none",
      page: 2,
    })).resolves.toEqual({
      universities: [expect.objectContaining({
        slug: "university-of-minnesota",
        publishedSeasonCount: 2,
        publishedJobCount: 4,
        researchClassification: expect.objectContaining({
          scheme: "carnegie_research",
          code: "-2",
          label: "No research designation",
          sourceName: "Carnegie Classifications",
          sourceUrl: "https://carnegie.example/data",
          license: "CC BY-NC-SA 4.0",
        }),
        institutionalClassification: expect.objectContaining({
          scheme: "carnegie_institutional",
          code: "21",
        }),
      })],
      totalCount: 73,
    });

    expect(db.calls).toHaveLength(1);
    const call = db.calls[0];
    expect(call.query).toContain("jobs.status = 'published'");
    expect(call.query).toContain("jobs.university_id = universities.id");
    expect(call.query).toContain("count(distinct jobs.season_id)");
    expect(call.query).toContain("from university_aliases");
    expect(call.query).toContain("public_universities.region ilike");
    expect(call.query).not.toContain("public_universities.city ilike");
    expect(call.query).not.toContain("public_universities.state_province ilike");
    expect(call.query).not.toContain("public_universities.country ilike");
    expect(call.query).toContain("classification_scheme = 'carnegie_research'");
    expect(call.query).toContain("classification_scheme = 'carnegie_institutional'");
    expect(call.query).toContain("count(*) over ()");
    expect(call.query).toContain("lower(public_universities.name)");
    expect(call.values).toContain("%Carlson%");
    expect(call.values).toContain("-2");
    expect(call.values.slice(-2)).toEqual([50, 50]);
    expect(db.deadlineCalls).toEqual(["public.universities-page"]);
  });

  it("preserves directory counts for an out-of-range page", async () => {
    db.rowQueue = [[], [{ total_count: 61 }]];
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await expect(listUniversitiesPage({
      q: "systems",
      research: "r1",
      page: 3,
    })).resolves.toEqual({ universities: [], totalCount: 61 });

    expect(db.calls).toHaveLength(2);
    expect(db.calls[1].query).toContain("select count(*)::integer as total_count");
    expect(db.calls[1].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].values).toContain("R1");
    expect(db.calls[1].values).toContain("R1");
    expect(db.deadlineCalls).toEqual([
      "public.universities-page",
      "public.universities-page-count",
    ]);
  });

  it.each([
    ["r1", "R1"],
    ["r2", "R2"],
    ["rcu", "RCU"],
    ["none", "-2"],
  ] as const)("maps the %s directory filter to Carnegie code %s", async (research, code) => {
    db.rowQueue = [[]];
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await listUniversitiesPage({ q: "", research, page: 1 });

    expect(db.calls[0].values).toContain(code);
  });

  it("filters unavailable research classifications by a missing row, not code -2", async () => {
    db.rowQueue = [[]];
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await listUniversitiesPage({ q: "", research: "unavailable", page: 1 });

    expect(db.calls[0].query).toContain(
      "research_classification.classification_code is null",
    );
    expect(db.calls[0].values).not.toContain("-2");
  });

  it("distinguishes an official no-designation record from unavailable sample data", async () => {
    db.useSampleData = true;
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await expect(listUniversitiesPage({
      q: "",
      research: "none",
      page: 1,
    })).resolves.toMatchObject({
      totalCount: 1,
      universities: [{
        slug: "lakeside-college",
        researchClassification: {
          code: "-2",
          label: "No research designation",
        },
      }],
    });
    await expect(listUniversitiesPage({
      q: "",
      research: "unavailable",
      page: 1,
    })).resolves.toMatchObject({
      totalCount: 1,
      universities: [{
        slug: "european-business-school",
        researchClassification: null,
      }],
    });
    expect(db.calls).toEqual([]);
  });

  it("searches sample aliases and aggregates exact links across seasons", async () => {
    db.useSampleData = true;
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    const page = await listUniversitiesPage({
      q: "Carlson",
      research: null,
      page: 1,
    });
    expect(page).toMatchObject({
      totalCount: 1,
      universities: [{
        slug: "university-of-minnesota",
        publishedSeasonCount: 2,
        publishedJobCount: 2,
      }],
    });
    expect(Object.keys(page.universities[0]).sort()).toEqual([
      "institutionalClassification",
      "name",
      "publishedJobCount",
      "publishedSeasonCount",
      "region",
      "researchClassification",
      "slug",
      "updatedAt",
    ]);
    expect(db.calls).toEqual([]);
  });

  it("searches the public directory by region but not detailed location", async () => {
    db.useSampleData = true;
    const { listUniversitiesPage } = await import("@/lib/db/queries");

    await expect(listUniversitiesPage({
      q: "Minneapolis",
      research: null,
      page: 1,
    })).resolves.toEqual({ universities: [], totalCount: 0 });
    await expect(listUniversitiesPage({
      q: "North America",
      research: null,
      page: 1,
    })).resolves.toMatchObject({
      universities: expect.arrayContaining([
        expect.objectContaining({ slug: "university-of-minnesota" }),
      ]),
    });
    expect(db.calls).toEqual([]);
  });

  it("loads an exact canonical public university profile with latest classifications", async () => {
    db.rowQueue = [[makeUniversityDirectoryRow()]];
    const { getUniversityProfileBySlug } = await import("@/lib/db/queries");

    await expect(
      getUniversityProfileBySlug("university-of-minnesota"),
    ).resolves.toMatchObject({
      slug: "university-of-minnesota",
      website: "https://umn.edu",
      publishedJobCount: 4,
      researchClassification: { code: "R1", editionYear: 2025 },
    });

    expect(db.calls[0].query).toContain("universities.slug =");
    expect(db.calls[0].query).toContain("jobs.university_id = universities.id");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).toContain("public_jobs.published_job_count > 0");
    expect(db.calls[0].values).toContain("university-of-minnesota");
    expect(db.deadlineCalls).toEqual(["public.university-detail"]);
  });

  it("looks up stored university slugs exactly without assuming a format", async () => {
    const storedSlug = "University_of_Minnesota";
    db.rowQueue = [
      [makeUniversityDirectoryRow({ slug: storedSlug })],
      [makeJobRow({ total_count: 1 })],
    ];
    const { getUniversityProfileBySlug, listUniversityJobsPage } = await import("@/lib/db/queries");

    await expect(getUniversityProfileBySlug(storedSlug)).resolves.toMatchObject({
      slug: storedSlug,
    });
    await expect(listUniversityJobsPage(storedSlug, 1)).resolves.toMatchObject({
      totalCount: 1,
      jobs: [{ id: "job_1" }],
    });
    expect(db.calls).toHaveLength(2);
    expect(db.calls[0].values).toContain(storedSlug);
    expect(db.calls[1].values).toContain(storedSlug);
  });

  it("pages published university jobs across seasons in newest-first order", async () => {
    db.rowQueue = [[makeJobRow({ total_count: 58 })]];
    const { listUniversityJobsPage } = await import("@/lib/db/queries");

    await expect(
      listUniversityJobsPage("university-of-minnesota", 2),
    ).resolves.toMatchObject({ totalCount: 58, jobs: [{ id: "job_1" }] });

    const call = db.calls[0];
    expect(call.query).toContain("jobs.university_id = universities.id");
    expect(call.query).toContain("jobs.status = 'published'");
    expect(call.query).toContain("universities.slug =");
    expect(call.query).toContain("seasons.starts_on desc nulls last");
    expect(call.query).toContain("jobs.posted_on desc nulls last");
    expect(call.query).toContain("jobs.created_at desc");
    expect(call.values.slice(-2)).toEqual([50, 50]);
    expect(db.deadlineCalls).toEqual(["public.university-jobs-page"]);
  });

  it("orders and pages sample university history without SQL", async () => {
    db.useSampleData = true;
    const { listUniversityJobsPage } = await import("@/lib/db/queries");

    await expect(
      listUniversityJobsPage("university-of-minnesota", 1),
    ).resolves.toMatchObject({
      totalCount: 2,
      jobs: [{ id: "sample_1" }, { id: "sample_4" }],
    });
    await expect(
      listUniversityJobsPage("university-of-minnesota", 2),
    ).resolves.toEqual({ jobs: [], totalCount: 2 });
    await expect(
      listUniversityJobsPage("unknown-university", 1),
    ).resolves.toBeUndefined();
    expect(db.calls).toEqual([]);
  });

  it("returns an empty valid university jobs page but not an unknown profile", async () => {
    db.rowQueue = [[], [{ total_count: 2 }], [], [{ total_count: 0 }]];
    const { listUniversityJobsPage } = await import("@/lib/db/queries");

    await expect(
      listUniversityJobsPage("university-of-minnesota", 9),
    ).resolves.toEqual({ jobs: [], totalCount: 2 });
    await expect(
      listUniversityJobsPage("unknown-university", 9),
    ).resolves.toBeUndefined();

    expect(db.deadlineCalls).toEqual([
      "public.university-jobs-page",
      "public.university-jobs-page-count",
      "public.university-jobs-page",
      "public.university-jobs-page-count",
    ]);
  });

  it("returns only job-bearing canonical university slugs for web links", async () => {
    db.rowQueue = [[{
      id: "550e8400-e29b-41d4-a716-446655440000",
      slug: "university-of-minnesota",
    }]];
    const { listPublishedUniversitySlugsByIds } = await import("@/lib/db/queries");

    await expect(listPublishedUniversitySlugsByIds([
      "550e8400-e29b-41d4-a716-446655440000",
      "550e8400-e29b-41d4-a716-446655440000",
    ])).resolves.toEqual({
      "550e8400-e29b-41d4-a716-446655440000": "university-of-minnesota",
    });

    expect(db.calls[0].query).toContain("universities.id = any");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].values).toContainEqual([
      "550e8400-e29b-41d4-a716-446655440000",
    ]);
    expect(db.deadlineCalls).toEqual(["public.university-slugs"]);
  });

  it("lists one sitemap record per job-bearing canonical university", async () => {
    db.rowQueue = [[{
      slug: "university-of-minnesota",
      updated_at: "2026-08-29T00:00:00.000Z",
    }]];
    const { listSitemapUniversities } = await import("@/lib/db/queries");

    await expect(listSitemapUniversities()).resolves.toEqual([{
      slug: "university-of-minnesota",
      updatedAt: "2026-08-29T00:00:00.000Z",
    }]);
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).toContain("max(university_classifications.updated_at)");
    expect(db.deadlineCalls).toEqual(["public.university-sitemap"]);
  });

  it("bounds saved-filter reads used by personalized season pages", async () => {
    db.rowQueue = [[{
      id: "filter_1",
      user_id: "user_1",
      name: "Europe tenure track",
      query: "systems",
      job_types: ["tenure-track"],
      regions: ["Europe"],
      tenure_tracks: ["tenure-track"],
      research_classifications: ["r1", "unavailable"],
      created_at: "2026-07-15T12:00:00.000Z",
      updated_at: "2026-07-16T12:00:00.000Z",
    }]];
    const { listSavedJobFiltersForUser } = await import("@/lib/db/queries");

    await expect(listSavedJobFiltersForUser("user_1")).resolves.toEqual([
      expect.objectContaining({
        id: "filter_1",
        userId: "user_1",
        name: "Europe tenure track",
        q: "systems",
        researchClassifications: ["r1", "unavailable"],
      }),
    ]);
    expect(db.calls[0].query).toContain("from saved_job_filters");
    expect(db.calls[0].values).toEqual(["user_1"]);
    expect(db.deadlineCalls).toEqual(["personalization.saved-job-filters"]);
  });

  it("persists Carnegie research selections with a saved job filter", async () => {
    db.rowQueue = [[{
      id: "filter_1",
      user_id: "user_1",
      name: "R1 and R2",
      query: "",
      job_types: [],
      regions: [],
      tenure_tracks: [],
      research_classifications: ["r1", "r2"],
      created_at: "2026-07-15T12:00:00.000Z",
      updated_at: "2026-07-15T12:00:00.000Z",
    }]];
    const { insertSavedJobFilter } = await import("@/lib/db/queries");

    await expect(insertSavedJobFilter({
      userId: "user_1",
      name: "R1 and R2",
      q: "",
      types: [],
      regions: [],
      tenureTracks: [],
      researchClassifications: ["r1", "r2"],
    })).resolves.toMatchObject({ researchClassifications: ["r1", "r2"] });

    expect(db.calls[0].query).toContain("research_classifications");
    expect(db.calls[0].values).toContainEqual(["r1", "r2"]);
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
    expect(db.calls[0].query).not.toContain("jobs.*");
    expect(db.calls[0].query).not.toContain("join seasons");
    expect(db.calls[0].query).toContain(
      "coalesce(universities.name, jobs.university) as university",
    );
    expect(db.calls[0].query).toContain("left join universities");
    expect(db.calls[0].query).not.toContain("5000");
    expect(db.calls[0].values).toContain("season_2026");
  });

  it("loads a submitted job through an owner-scoped lookup", async () => {
    db.rowQueue = [[makeJobRow({ submitted_by: "user_1" })]];
    const { getSubmittedJobByIdForUser } = await import("@/lib/db/queries");

    await expect(getSubmittedJobByIdForUser("user_1", "job_1")).resolves.toMatchObject({
      id: "job_1",
      submittedBy: "user_1",
    });

    expect(db.calls[0].query).toContain("jobs.id =");
    expect(db.calls[0].query).toContain("jobs.submitted_by =");
    expect(db.calls[0].values).toEqual(expect.arrayContaining(["job_1", "user_1"]));
  });

  it("uses deterministic timestamp and ID ordering for paginated private collections", async () => {
    db.rowQueue = [[], [], []];
    const {
      listApplicationEvents,
      listModerationJobs,
      listSubmittedJobsForUser,
    } = await import("@/lib/db/queries");

    await listModerationJobs(makeUser({ role: "moderator" }), { limit: 51 });
    await listSubmittedJobsForUser("user_1", { limit: 51 });
    await listApplicationEvents("app_1", "user_1", { limit: 51 });

    expect(db.calls[0].query).toContain("order by jobs.created_at desc, jobs.id desc");
    expect(db.calls[1].query).toContain("order by jobs.created_at desc, jobs.id desc");
    expect(db.calls[2].query).toContain(
      "order by application_events.occurred_at desc, application_events.id desc",
    );
    expect(db.deadlineCalls).toEqual(["tracker.application-events"]);
  });

  it("filters and maps private pending-suggestion counts for the moderation queue", async () => {
    db.rowQueue = [[makeJobRow({
      pending_suggestion_count: 2,
      oldest_pending_suggestion_at: "2026-07-27T12:00:00.000Z",
    })]];
    const { listModerationJobs } = await import("@/lib/db/queries");

    await expect(
      listModerationJobs(
        makeUser({ role: "moderator" }),
        { suggestions: "pending" },
      ),
    ).resolves.toEqual([
      expect.objectContaining({
        id: "job_1",
        pendingSuggestionCount: 2,
        oldestPendingSuggestionAt: "2026-07-27T12:00:00.000Z",
      }),
    ]);

    expect(db.calls[0].query).toContain("left join lateral");
    expect(db.calls[0].query).toContain(
      "job_edit_suggestions.status = 'pending'",
    );
    expect(db.calls[0].query).toContain(
      "pending_suggestions.pending_count > 0",
    );
    expect(db.calls[0].values).toContain("pending");
  });

  it("counts authorized pending jobs and reviewable AI suggestions in one query", async () => {
    db.rowQueue = [[{
      pending_job_count: "4",
      pending_suggestion_count: "7",
    }]];
    const { getModerationAttentionCounts } = await import("@/lib/db/queries");

    await expect(
      getModerationAttentionCounts(makeUser({ role: "member" })),
    ).resolves.toEqual({
      pendingJobs: 4,
      pendingSuggestions: 7,
    });

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("with authorized_jobs as materialized");
    expect(db.calls[0].query).toContain(
      "jobs.status in ('pending', 'published')",
    );
    expect(db.calls[0].query).toContain(
      "authorized_jobs.status = 'pending'",
    );
    expect(db.calls[0].query).toContain(
      "job_edit_suggestions.status = 'pending'",
    );
    expect(db.calls[0].query).toContain(
      "suggestion_jobs.status = 'published'",
    );
    expect(db.calls[0].query).toContain("from season_moderators");
    expect(db.calls[0].values).toEqual(
      expect.arrayContaining([false, "user_1"]),
    );
    expect(db.deadlineCalls).toEqual(["moderation.attention-counts"]);
  });

  it.each<{ sort: JobSort; orderBy: string }>([
    {
      sort: { key: "deadline", direction: "asc" },
      orderBy: "jobs.deadline asc nulls last, jobs.created_at desc, jobs.id asc",
    },
    {
      sort: { key: "deadline", direction: "desc" },
      orderBy: "jobs.deadline desc nulls last, jobs.created_at desc, jobs.id asc",
    },
    {
      sort: { key: "posted", direction: "asc" },
      orderBy: "jobs.posted_on asc nulls last, jobs.created_at desc, jobs.id asc",
    },
    {
      sort: { key: "posted", direction: "desc" },
      orderBy: "jobs.posted_on desc nulls last, jobs.created_at desc, jobs.id asc",
    },
    {
      sort: { key: "added", direction: "asc" },
      orderBy: "jobs.created_at asc, jobs.id asc",
    },
    {
      sort: { key: "added", direction: "desc" },
      orderBy: "jobs.created_at desc, jobs.id desc",
    },
  ])("uses the allowlisted $sort SQL order across job collections", async ({ sort, orderBy }) => {
    db.rowQueue = [[], [], [], []];
    const {
      listModerationJobs,
      listPublishedJobs,
      listPublishedJobsPageForSeason,
      listSubmittedJobsForUser,
    } = await import("@/lib/db/queries");

    await listPublishedJobs({ sort });
    await listPublishedJobsPageForSeason("2026", { sort }, 1);
    await listModerationJobs(makeUser({ role: "moderator" }), { sort });
    await listSubmittedJobsForUser("user_1", { sort });

    expect(db.calls).toHaveLength(4);
    for (const callIndex of [0, 1, 2, 3]) {
      expect(db.calls[callIndex].query).toContain(`order by ${orderBy}`);
      expect(db.calls[callIndex].values).not.toContain(sort.key);
      expect(db.calls[callIndex].values).not.toContain(sort.direction);
    }
  });

  it("locks and rechecks the candidate season in the transaction before inserting", async () => {
    db.rowQueue = [
      [],
      [],
      [makeJobRow({
        id: "job_new",
        status: "pending",
        source: "user_submission",
        deadline_is_priority: true,
      })],
      [],
    ];
    const { insertJobSubmission } = await import("@/lib/db/queries");

    await expect(insertJobSubmission(makeJobSubmission({
      deadlineIsPriority: true,
    }))).resolves.toMatchObject({
      id: "job_new",
      deadlineIsPriority: true,
      postedOn: "2026-07-15",
    });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(4);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("pg_advisory_xact_lock");
    expect(db.calls[0].values).toContain("season_2026");
    expect(db.calls[1].query).toContain("jobs.status in ('pending', 'published')");
    expect(db.calls[1].query).toContain("jobs.season_id is not distinct from");
    expect(db.calls[2].query).toContain("insert into jobs");
    expect(db.calls[2].query).toContain("application_url");
    expect(db.calls[2].values).toContain("https://apply.example.edu/jobs/new");
    expect(db.calls[2].query).toContain("deadline_is_priority");
    expect(db.calls[2].values).toContain(true);
    expect(db.calls[2].query).toContain("posted_on");
    expect(db.calls[2].values).toContain("2026-07-15");
    expect(db.calls[3].query).toContain("insert into audit_log");
    expect(db.freshTransactionCalls).toEqual(["jobs.submit"]);
  });

  it("persists and audits a guest submission with a null actor", async () => {
    db.rowQueue = [
      [],
      [],
      [makeJobRow({
        id: "job_guest",
        status: "published",
        submitter_anonymous: true,
        posted_on: null,
      })],
      [],
    ];
    const { insertJobSubmission } = await import("@/lib/db/queries");

    const inserted = await insertJobSubmission(
      makeJobSubmission({
        status: "published",
        submittedBy: null,
        submitterAnonymous: true,
        postedOn: "",
        auditAction: "job.published.direct",
      }),
    );

    const insertCall = db.calls.find((call) => call.query.includes("insert into jobs"));
    const auditCall = db.calls.find((call) => call.query.includes("insert into audit_log"));
    expect(inserted.postedOn).toBe("");
    expect(insertCall?.query).toContain("posted_on");
    expect(insertCall?.values).not.toContain("");
    expect(insertCall?.values).toContain(null);
    expect(auditCall?.values[0]).toBeNull();
    expect(auditCall?.values[1]).toBe("job.published.direct");
    expect(db.freshTransactionCalls).toEqual(["jobs.submit"]);
  });

  it("rejects a duplicate found by the locked recheck without inserting or auditing", async () => {
    db.rowQueue = [[], [makeJobRow()]];
    const { insertJobSubmission } = await import("@/lib/db/queries");

    await expect(
      insertJobSubmission(
        makeJobSubmission({
          positionName: "Different position",
          university: "Different University",
          schoolDepartment: "Different Department",
          url: "https://example.edu/jobs/1?utm_source=submission",
        }),
      ),
    ).rejects.toThrow("This job appears to already exist in the public database");

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(2);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("pg_advisory_xact_lock");
    expect(db.calls[1].query).toContain("jobs.status in ('pending', 'published')");
    expect(db.calls.some((call) => call.query.includes("insert into jobs"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
    expect(db.freshTransactionCalls).toEqual(["jobs.submit"]);
  });

  it("authorizes a season grant against the target job inside the moderation transaction", async () => {
    db.rowQueue = [[{
      id: "job_1",
      season_id: "season_1",
      status: "published",
      slug: "job-slug",
      season_slug: "2026",
    }], []];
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

  it("bounds moderation job detail reads with a named deadline", async () => {
    db.rowQueue = [[]];
    const { getModerationJobById } = await import("@/lib/db/queries");

    await expect(
      getModerationJobById(
        makeUser({ role: "moderator" }),
        "550e8400-e29b-41d4-a716-446655440000",
      ),
    ).resolves.toBeUndefined();

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("where jobs.id = $");
    expect(db.calls[0].query).toContain("season_moderators");
    expect(db.deadlineCalls).toEqual(["moderation.job-detail"]);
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

  it("rechecks active moderator access for status transitions", async () => {
    db.rowQueue = [[{
      id: "job_1",
      season_id: "season_2026",
      status: "published",
      slug: "job-slug",
      season_slug: "2026",
    }], []];
    const { moderateJob } = await import("@/lib/db/queries");

    await expect(
      moderateJob({ action: "republish", actor: makeUser({ role: "moderator" }), jobId: "job_1" }),
    ).resolves.toEqual({ slug: "job-slug", seasonSlug: "2026" });

    expect(db.calls[0].query).toContain("actor.suspended_at is null");
    expect(db.calls[0].query).toContain("actor.role in ('moderator', 'admin')");
    expect(db.calls[0].query).toContain("for share of actor");
    expect(db.calls[0].values).toContain("archived");
    expect(db.calls[0].values).toContain("published");
    expect(db.calls[1].values).toContain("job.republished");
  });

  it.each([
    ["approve", "pending", "published", "job.approved"],
    ["reject", "pending", "rejected", "job.rejected"],
    ["archive", "published", "archived", "job.archived"],
    ["reopen", "rejected", "pending", "job.reopened"],
    ["republish", "archived", "published", "job.republished"],
  ] as const)(
    "enforces the %s job status transition",
    async (action, expectedStatus, nextStatus, auditAction) => {
      db.rowQueue = [[{
        id: "job_1",
        season_id: "season_2026",
        status: nextStatus,
        slug: "job-slug",
        season_slug: "2026",
      }], []];
      const { moderateJob } = await import("@/lib/db/queries");

      await moderateJob({ action, actor: makeUser({ role: "admin" }), jobId: "job_1" });

      expect(db.calls[0].values).toContain(expectedStatus);
      expect(db.calls[0].values).toContain(nextStatus);
      expect(
        db.calls.find((call) => call.values.includes(auditAction))?.values,
      ).toContain(auditAction);
      if (action === "archive") {
        expect(db.calls[1].query).toContain("update job_edit_suggestions");
        expect(db.calls[1].query).toContain("status = 'superseded'");
      }
    },
  );

  it("atomically authorizes owners and moderators when unpublishing a job", async () => {
    db.rowQueue = [[{
      slug: "job-slug",
      season_slug: "2026",
    }], []];
    const { unpublishJobByActor } = await import("@/lib/db/queries");

    await expect(unpublishJobByActor({
      actor: makeUser({ role: "member" }),
      jobId: "job_1",
    })).resolves.toEqual({ slug: "job-slug", seasonSlug: "2026" });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(3);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("actor.suspended_at is null");
    expect(db.calls[0].query).toContain("actor.role in ('moderator', 'admin')");
    expect(db.calls[0].query).toContain("jobs.submitted_by = actor.id");
    expect(db.calls[0].query).toContain("season_moderators.season_id = jobs.season_id");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).toContain("status = 'archived'");
    expect(db.calls[1].query).toContain("update job_edit_suggestions");
    expect(db.calls[1].query).toContain("status = 'superseded'");
    expect(db.calls[2].values).toContain("job.archived");
    expect(db.calls[2].values).toContain('{"from":"published","to":"archived"}');
  });

  it("supersedes and privately audits pending suggestions in the archive transaction", async () => {
    db.rowQueue = [
      [{ slug: "job-slug", season_slug: "2026" }],
      [],
      [],
    ];
    const { unpublishJobByActor } = await import("@/lib/db/queries");

    await unpublishJobByActor({
      actor: makeUser({ role: "admin" }),
      jobId: "job_1",
    });

    expect(db.calls).toHaveLength(3);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[1].query).toContain("update job_edit_suggestions");
    expect(db.calls[1].query).toContain("insert into audit_log");
    expect(db.calls[1].query).toContain("'job.suggestion_superseded'");
    expect(db.calls[1].query).toContain("'job_edit_suggestion'");
    expect(db.calls[1].values).toEqual(expect.arrayContaining([
      "job_1",
      "job_archived",
    ]));
    expect(db.calls[2].values).toContain("job.archived");
  });

  it("does not audit an unauthorized unpublish attempt", async () => {
    db.rowQueue = [[], [{ status: "published" }]];
    const { unpublishJobByActor } = await import("@/lib/db/queries");

    await expect(unpublishJobByActor({
      actor: makeUser({ role: "member" }),
      jobId: "job_1",
    })).rejects.toThrow("Unable to unpublish this job");

    expect(db.calls).toHaveLength(2);
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("reports a stale published state without auditing", async () => {
    db.rowQueue = [[], [{ status: "archived" }]];
    const { unpublishJobByActor } = await import("@/lib/db/queries");

    await expect(unpublishJobByActor({
      actor: makeUser({ role: "admin" }),
      jobId: "job_1",
    })).rejects.toThrow("Published job not found");

    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("returns a deliberately safe admin account record", async () => {
    db.rowQueue = [
      [makeUserRow({
        password_username: "maya.chen",
        has_passkey: true,
        suspended_at: "2026-07-15T12:00:00.000Z",
      })],
      [{
        season_id: "season_2026",
        season_slug: "2026",
        season_name: "Stored season name",
      }],
    ];
    const { getAdminUserById } = await import("@/lib/db/queries");

    await expect(getAdminUserById("user_1")).resolves.toEqual({
      id: "user_1",
      name: "Maya Chen",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
      suspendedAt: "2026-07-15T12:00:00.000Z",
      hasPasskey: true,
      passwordUsername: "maya.chen",
      seasonModeratorGrants: [{
        seasonId: "season_2026",
        seasonSlug: "2026",
        seasonName: "2026-27 Job Market",
      }],
    });
    const sql = db.calls.map((call) => call.query).join("\n");
    expect(sql).not.toContain("password_hash");
    expect(sql).not.toContain("credential_id");
    expect(sql).not.toContain("public_key");
    expect(sql).not.toContain("token_hash");
  });

  it("edits public job fields without changing slugs or provenance", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
      [],
      [],
      [],
      [],
      [],
      [{ slug: "2026" }],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      input: {
        seasonId: "season_2026",
        universityId: "university_1",
        positionName: "Updated Assistant Professor",
        university: "University of Minnesota",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/updated",
        applicationUrl: "https://apply.example.edu/jobs/updated",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-11-01",
        deadlineIsPriority: true,
        postedOn: "2026-07-20",
        region: "North America",
      },
    })).resolves.toMatchObject({ slug: "assistant-professor-information-systems" });

    const updateCall = db.calls.find((call) => call.query.includes("update jobs") && call.query.includes("position_name"));
    expect(updateCall?.query).toContain("canonical_url");
    expect(updateCall?.query).toContain("application_url");
    expect(updateCall?.values).toContain("https://apply.example.edu/jobs/updated");
    expect(updateCall?.query).toContain("posted_on");
    expect(updateCall?.values).toContain("2026-07-20");
    expect(updateCall?.query).toContain("deadline_is_priority");
    expect(updateCall?.values).toContain(true);
    expect(updateCall?.query).not.toContain("slug =");
    expect(updateCall?.query).not.toContain("source =");
    expect(db.calls.some((call) => call.values.includes("job.updated"))).toBe(true);
    expect(db.freshTransactionCalls).toEqual(["moderation.update-job"]);
  });

  it("merges partial job edits after locking the authorized target", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
      [],
      [],
      [],
      [],
      [],
      [{ slug: "2026" }],
      [makeJobRow({ deadline: "2026-12-01", edit_history: [] })],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      expectedStatus: "published",
      input: { deadline: "2026-12-01" },
    })).resolves.toMatchObject({
      slug: "assistant-professor-information-systems",
      waybackSourceUrl: "https://example.edu/jobs/1",
    });

    const targetCall = db.calls[0];
    expect(targetCall.query).toContain("for update of jobs");
    expect(targetCall.query).toContain("jobs.status =");
    expect(targetCall.query).toContain("jobs.submitted_by = actor.id");
    const updateCall = db.calls.find(
      (call) => call.query.includes("update jobs") && call.query.includes("position_name"),
    );
    expect(updateCall?.values).toEqual(expect.arrayContaining([
      "Assistant Professor in Information Systems",
      "https://example.edu/jobs/1",
      "https://apply.example.edu/jobs/1",
      "2026-12-01",
    ]));
  });

  it("rejects a priority policy when the locked job has no deadline", async () => {
    db.rowQueue = [
      [makeJobRow({ deadline: null, deadline_is_priority: false })],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      expectedStatus: "published",
      input: { deadlineIsPriority: true },
    })).rejects.toThrow("A priority deadline requires a deadline date");

    expect(db.calls.some((call) => call.query.includes("update jobs"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it.each([
    { status: "published", deadline: "2026-10-01" },
    { status: "pending", deadline: "2026-12-01" },
  ])("provides no archive candidate for a $status job edit without a public change", async ({
    status, deadline,
  }) => {
    db.rowQueue = [
      [makeJobRow({ status })],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
      [],
      [],
      [],
      ...(status === "pending" ? [[], []] : []),
      [{ slug: "2026" }],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    const result = await updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      input: { deadline },
    });
    expect(result).not.toHaveProperty("waybackSourceUrl");
    expect(db.calls.some((call) => call.query.includes("update jobs"))).toBe(status === "pending");
  });

  it("rejects a region that conflicts with the locked canonical university", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      input: { region: "Europe" },
    })).rejects.toThrow("The linked university determines this job's region");

    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("preserves the locked region when moving from a linked to an unlisted university", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2026" }],
      [],
      [],
      [],
      [],
      [],
      [{ slug: "2026" }],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      input: { university: "Unlisted University", universityId: "" },
    });

    const updateCall = db.calls.find(
      (call) => call.query.includes("update jobs") && call.query.includes("position_name"),
    );
    expect(updateCall?.values[2]).toBeNull();
    expect(updateCall?.values[3]).toBe("Unlisted University");
    expect(updateCall?.values).toContain("North America");
  });

  it("rolls back when the requested published job changed status before its lock", async () => {
    db.rowQueue = [[], [{ status: "archived" }]];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "moderator" }),
      jobId: "job_1",
      expectedStatus: "published",
      input: { deadline: "2026-12-01" },
    })).rejects.toThrow("Published job not found");

    expect(db.calls.some((call) => call.query.includes("update jobs"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("prevents a season moderator from moving a job outside granted seasons", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2027" }],
      [makeUniversityRow()],
      [],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser(),
      jobId: "job_1",
      input: {
        seasonId: "season_2027",
        universityId: "university_1",
        positionName: "Assistant Professor in Information Systems",
        university: "University of Minnesota",
        schoolDepartment: "Carlson School of Management",
        url: "https://example.edu/jobs/1",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        postedOn: "2026-07-15",
        region: "North America",
      },
    })).rejects.toThrow("You do not have permission to move this job to that season");

    expect(db.calls[3].query).not.toContain("submitted_by");
    expect(db.calls[3].query).toContain("actor.role in ('moderator', 'admin')");
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("rejects a canonical URL conflict while excluding the edited job", async () => {
    db.rowQueue = [
      [makeJobRow()],
      [{ id: "season_2026" }],
      [makeUniversityRow()],
      [],
      [],
      [{ id: "job_2" }],
    ];
    const { updateJobByModerator } = await import("@/lib/db/queries");

    await expect(updateJobByModerator({
      actor: makeUser({ role: "admin" }),
      jobId: "job_1",
      input: {
        seasonId: "season_2026",
        universityId: "university_1",
        positionName: "Assistant Professor in Information Systems",
        university: "University of Minnesota",
        schoolDepartment: "Carlson School of Management",
        url: "https://example.edu/jobs/duplicate?utm_source=moderation",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        postedOn: "2026-07-15",
        region: "North America",
      },
    })).rejects.toThrow("This job appears to already exist in the public database");

    const conflictCall = db.calls[5];
    expect(conflictCall.query).toContain("canonical_url =");
    expect(conflictCall.query).toContain("season_id is not distinct from");
    expect(conflictCall.query).toContain("id <>");
    expect(conflictCall.values).toContain("job_1");
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("searches admin accounts by safe identity fields with role and status filters", async () => {
    db.rowQueue = [[]];
    const { listAdminUsers } = await import("@/lib/db/queries");

    await listAdminUsers({
      q: "maya",
      role: "moderator",
      status: "suspended",
      limit: 51,
      offset: 50,
    });

    const query = db.calls[0].query;
    expect(query).toContain("users.name ilike");
    expect(query).toContain("users.id::text ilike");
    expect(query).toContain("password_credentials.username ilike");
    expect(query).toContain("users.role =");
    expect(query).toContain("users.suspended_at is not null");
    expect(query).not.toContain("password_hash");
    expect(db.calls[0].values).toEqual(expect.arrayContaining(["maya", "moderator", "suspended", 51, 50]));
  });

  it("updates and audits an account only after rechecking the active admin", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "user_2" })],
      [{ id: "user_2" }],
      [],
    ];
    const { updateUserByAdmin } = await import("@/lib/db/queries");

    await updateUserByAdmin({
      actorId: "admin_1",
      targetUserId: "user_2",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      name: "Updated User",
      role: "moderator",
    });

    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("role = 'admin'");
    expect(db.calls[0].query).toContain("suspended_at is null");
    expect(db.calls[2].query).toContain("date_trunc('milliseconds', updated_at)");
    expect(db.calls[3].values).toContain("user.updated");
  });

  it("rejects an administrator changing their own role", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "admin_1", role: "admin" })],
    ];
    const { updateUserByAdmin } = await import("@/lib/db/queries");

    await expect(updateUserByAdmin({
      actorId: "admin_1",
      targetUserId: "admin_1",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      name: "Maya Chen",
      role: "member",
    })).rejects.toThrow("You cannot change your own administrator role");

    expect(db.calls.some((call) => call.query.includes("update users"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("preserves the last active administrator", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "admin_2", role: "admin" })],
      [],
    ];
    const { updateUserByAdmin } = await import("@/lib/db/queries");

    await expect(updateUserByAdmin({
      actorId: "admin_1",
      targetUserId: "admin_2",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      name: "Maya Chen",
      role: "moderator",
    })).rejects.toThrow("At least one active administrator must remain");

    expect(db.calls[2].query).toContain("role = 'admin'");
    expect(db.calls[2].query).toContain("suspended_at is null");
  });

  it("rejects a stale admin account update without writing an audit entry", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "user_2" })],
    ];
    const { updateUserByAdmin } = await import("@/lib/db/queries");

    await expect(updateUserByAdmin({
      actorId: "admin_1",
      targetUserId: "user_2",
      expectedUpdatedAt: "2026-05-02T00:00:00.000Z",
      name: "Updated User",
      role: "moderator",
    })).rejects.toThrow("User account changed before this update completed. Refresh and try again.");

    expect(db.calls.some((call) => call.query.includes("insert into audit_log"))).toBe(false);
  });

  it("adds and audits a season moderator grant", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [{ id: "user_2" }],
      [{ id: "season_2026", slug: "2026" }],
      [{ season_id: "season_2026" }],
      [],
    ];
    const { setSeasonModeratorGrantByAdmin } = await import("@/lib/db/queries");

    await setSeasonModeratorGrantByAdmin({
      actorId: "admin_1",
      targetUserId: "user_2",
      seasonId: "season_2026",
      granted: true,
    });

    expect(db.calls[1].query).toContain("select id from users");
    expect(db.calls[2].query).toContain("select id, slug from seasons");
    expect(db.calls[3].query).toContain("insert into season_moderators");
    expect(db.calls[4].values).toContain("user.season_moderator_granted");
    expect(db.calls.every((call) => call.transaction)).toBe(true);
  });

  it("suspends an account and revokes every active access path atomically", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "user_2" })],
      [{ id: "user_2" }],
      [], [], [], [], [], [],
    ];
    const { setUserSuspensionByAdmin } = await import("@/lib/db/queries");

    await setUserSuspensionByAdmin({
      actorId: "admin_1",
      targetUserId: "user_2",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      suspended: true,
    });

    const sql = db.calls.map((call) => call.query).join("\n");
    expect(sql).toContain("delete from sessions");
    expect(sql).toContain("update api_tokens");
    expect(sql).toContain("update oauth_refresh_tokens");
    expect(sql).toContain("delete from oauth_authorization_codes");
    expect(sql).toContain("delete from webauthn_challenges");
    expect(db.calls.at(-1)?.values).toContain("user.suspended");
    expect(db.calls.every((call) => call.transaction)).toBe(true);
  });

  it("rejects an administrator suspending their own account", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "admin_1", role: "admin" })],
    ];
    const { setUserSuspensionByAdmin } = await import("@/lib/db/queries");

    await expect(setUserSuspensionByAdmin({
      actorId: "admin_1",
      targetUserId: "admin_1",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      suspended: true,
    })).rejects.toThrow("You cannot suspend your own administrator account");

    expect(db.calls.some((call) => call.query.includes("update users"))).toBe(false);
  });

  it("reactivates an account without restoring revoked access", async () => {
    db.rowQueue = [
      [{ id: "admin_1" }],
      [makeUserRow({ id: "user_2", suspended_at: "2026-07-15T12:00:00.000Z" })],
      [{ id: "user_2" }],
      [],
    ];
    const { setUserSuspensionByAdmin } = await import("@/lib/db/queries");

    await setUserSuspensionByAdmin({
      actorId: "admin_1",
      targetUserId: "user_2",
      expectedUpdatedAt: "2026-05-01T00:00:00.000Z",
      suspended: false,
    });

    expect(db.calls[2].query).toContain("set suspended_at =");
    expect(db.calls[2].values).toContain(null);
    expect(db.calls.some((call) => call.query.includes("delete from sessions"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("update api_tokens"))).toBe(false);
    expect(db.calls[3].values).toContain("user.reactivated");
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
    expect(db.calls[0].query).toContain("stale_rate_limits");
    expect(db.calls[0].query).toContain("limit");
    expect(db.calls[0].query).toContain("for update skip locked");
    expect(db.calls[0].query).toContain("on conflict (rate_key) do update");
    expect(db.calls[0].query).toContain("returning attempt_count <=");
  });

  it("creates a user and their sole passkey in one transaction", async () => {
    db.rowQueue = [[makeUserRow()], []];
    const { createPasskeyUser } = await import("@/lib/db/queries");

    await expect(
      createPasskeyUser({
        id: "00000000-0000-4000-8000-000000000001",
        name: "Maya Chen",
        credential: {
          id: "credential-id",
          name: "Passkey",
          publicKey: new Uint8Array([1, 2, 3]),
          counter: 0,
          transports: ["internal"],
          deviceType: "multiDevice",
          backedUp: true,
        },
      }),
    ).resolves.toEqual({
      id: "user_1",
      name: "Maya Chen",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(2);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("insert into users");
    expect(db.calls[1].query).toContain("insert into passkey_credentials");
    expect(db.calls[1].values).toContain("credential-id");
  });

  it("adds a passkey credential to an existing user without inserting another user", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [{ passkey_count: 1 }],
      [],
      [{ auth_generation: 5 }],
      [],
    ];
    const { insertPasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasskeyCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      maximumPasskeys: 8,
      credential: {
        id: "credential-id",
        name: "Work laptop",
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    })).resolves.toEqual({ status: "added", authGeneration: 5 });

    expect(db.calls).toHaveLength(5);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("auth_generation =");
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[1].query).toContain("count(*)::integer");
    expect(db.calls[2].query).toContain("insert into passkey_credentials");
    expect(db.calls[2].query).toContain("display_name");
    expect(db.calls[2].values).toEqual(
      expect.arrayContaining(["user_1", "credential-id"]),
    );
    expect(db.calls[3].query).toContain("auth_generation = auth_generation + 1");
    expect(db.calls[4].query).toContain("delete from sessions");
  });

  it("does not add a passkey after the account generation changes", async () => {
    db.rowQueue = [[]];
    const { insertPasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasskeyCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 3,
      maximumPasskeys: 8,
      credential: {
        id: "credential-id",
        name: "Work laptop",
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    })).resolves.toEqual({ status: "account-changed" });
    expect(db.calls).toHaveLength(1);
  });

  it("enforces the passkey cap while holding the account lock", async () => {
    db.rowQueue = [[{ id: "user_1" }], [{ passkey_count: 8 }]];
    const { insertPasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasskeyCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      maximumPasskeys: 8,
      credential: {
        id: "credential-id",
        name: "Work laptop",
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    })).resolves.toEqual({ status: "limit-reached" });
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls).toHaveLength(2);
  });

  it("creates a user and password credential in one transaction without exposing the hash", async () => {
    db.rowQueue = [[makeUserRow()], []];
    const { createPasswordUser } = await import("@/lib/db/queries");

    await expect(
      createPasswordUser({
        name: "Maya Chen",
        username: "maya.chen",
        passwordHash: "scrypt-encoded-hash",
      }),
    ).resolves.toEqual({
      id: "user_1",
      name: "Maya Chen",
      role: "member",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
    });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(2);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("insert into users");
    expect(db.calls[1].query).toContain("insert into password_credentials");
    expect(db.calls[1].values).toContain("scrypt-encoded-hash");
  });

  it("adds a password credential and revokes existing sessions transactionally", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [],
      [{ auth_generation: 5 }],
      [],
    ];
    const { insertPasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      username: "maya.chen",
      passwordHash: "scrypt-encoded-hash",
    })).resolves.toBe(5);

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(4);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("suspended_at is null");
    expect(db.calls[0].query).toContain("auth_generation =");
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[1].query).toContain("insert into password_credentials");
    expect(db.calls[1].query).not.toContain("insert into users");
    expect(db.calls[1].values).toEqual(
      expect.arrayContaining(["user_1", "maya.chen", "scrypt-encoded-hash"]),
    );
    expect(db.calls[2].query).toContain("auth_generation = auth_generation + 1");
    expect(db.calls[3].query).toContain("delete from sessions");
  });

  it("does not add a password after the account generation changes", async () => {
    db.rowQueue = [[]];
    const { insertPasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 3,
      username: "maya.chen",
      passwordHash: "scrypt-encoded-hash",
    })).resolves.toBeNull();

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("auth_generation =");
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls.some((call) => call.query.includes("password_credentials"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("delete from sessions"))).toBe(false);
  });

  it("preserves password credential uniqueness errors for service mapping", async () => {
    const duplicate = Object.assign(new Error("duplicate password credential"), {
      code: "23505",
      constraint_name: "password_credentials_username_unique",
    });
    db.rowQueue = [[{ id: "user_1" }], duplicate];
    const { insertPasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(insertPasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      username: "maya.chen",
      passwordHash: "scrypt-encoded-hash",
    })).rejects.toMatchObject({
      code: "23505",
      constraint_name: "password_credentials_username_unique",
    });

    expect(db.calls).toHaveLength(2);
    expect(db.calls[1].query).toContain("insert into password_credentials");
    expect(db.calls.some((call) => call.query.includes("delete from sessions"))).toBe(false);
  });

  it("returns only the public sign-in method summary for an account", async () => {
    db.rowQueue = [[{ has_passkey: true, password_username: "maya.chen" }]];
    const { getAccountCredentialSummary } = await import("@/lib/db/queries");

    await expect(getAccountCredentialSummary("user_1")).resolves.toEqual({
      hasPasskey: true,
      passwordUsername: "maya.chen",
    });
    expect(db.calls[0].query).toContain("from passkey_credentials");
    expect(db.calls[0].query).toContain("from password_credentials");
    expect(db.calls[0].query).not.toContain("password_hash");
  });

  it("lists deliberate passkey summaries without verification material", async () => {
    db.rowQueue = [[{
      credential_id: "credential-id",
      display_name: "Work laptop",
      device_type: "multiDevice",
      backed_up: true,
      last_used_at: "2026-07-16T12:00:00.000Z",
      created_at: "2026-07-15T12:00:00.000Z",
    }]];
    const { listPasskeyCredentialsForUser } = await import("@/lib/db/queries");

    await expect(listPasskeyCredentialsForUser("user_1")).resolves.toEqual([{
      id: "credential-id",
      name: "Work laptop",
      deviceType: "multiDevice",
      backedUp: true,
      lastUsedAt: "2026-07-16T12:00:00.000Z",
      createdAt: "2026-07-15T12:00:00.000Z",
    }]);
    expect(db.calls[0].query).toContain("passkey_credentials.user_id =");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).not.toContain("public_key");
    expect(db.calls[0].query).not.toContain("counter");
  });

  it("lists only passkey IDs and transports for registration exclusion", async () => {
    db.rowQueue = [[{ credential_id: "credential-id", transports: ["internal"] }]];
    const { listPasskeyCredentialDescriptorsForUser } = await import("@/lib/db/queries");

    await expect(listPasskeyCredentialDescriptorsForUser("user_1")).resolves.toEqual([{
      id: "credential-id",
      transports: ["internal"],
    }]);
    expect(db.calls[0].query).not.toContain("public_key");
  });

  it("revokes an owned passkey while another sign-in method remains", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [{ owns_credential: true, passkey_count: 2, has_password: false }],
      [{ credential_id: "credential-id" }],
      [{ auth_generation: 5 }],
      [],
    ];
    const { revokePasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(revokePasskeyCredentialForUser({
      userId: "user_1",
      credentialId: "credential-id",
      expectedAuthGeneration: 4,
    })).resolves.toEqual({ status: "revoked", authGeneration: 5 });
    expect(db.beginCalls).toBe(1);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[2].query).toContain("delete from passkey_credentials");
    expect(db.calls[2].query).toContain("user_id =");
    expect(db.calls[2].query).toContain("credential_id =");
    expect(db.calls[3].query).toContain("auth_generation = auth_generation + 1");
    expect(db.calls[4].query).toContain("delete from sessions");
  });

  it("does not reveal or delete a passkey owned by another account", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [{ owns_credential: false, passkey_count: 1, has_password: true }],
    ];
    const { revokePasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(revokePasskeyCredentialForUser({
      userId: "user_1",
      credentialId: "other-user-credential",
      expectedAuthGeneration: 4,
    })).resolves.toEqual({ status: "not-found" });
    expect(db.calls).toHaveLength(2);
  });

  it("prevents revoking the last sign-in method while holding the user lock", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [{ owns_credential: true, passkey_count: 1, has_password: false }],
    ];
    const { revokePasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(revokePasskeyCredentialForUser({
      userId: "user_1",
      credentialId: "credential-id",
      expectedAuthGeneration: 4,
    })).resolves.toEqual({ status: "last-sign-in-method" });
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls).toHaveLength(2);
  });

  it("rejects passkey revocation after the account generation changes", async () => {
    db.rowQueue = [[]];
    const { revokePasskeyCredentialForUser } = await import("@/lib/db/queries");

    await expect(revokePasskeyCredentialForUser({
      userId: "user_1",
      credentialId: "credential-id",
      expectedAuthGeneration: 3,
    })).resolves.toEqual({ status: "account-changed" });
    expect(db.calls).toHaveLength(1);
  });

  it("updates a display name only for the selected user", async () => {
    db.rowQueue = [[{ id: "user_1" }]];
    const { updateUserDisplayName } = await import("@/lib/db/queries");

    await updateUserDisplayName("user_1", "Maya Rao");

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("update users");
    expect(db.calls[0].query).toContain("where id =");
    expect(db.calls[0].query).toContain("updated_at = now()");
    expect(db.calls[0].query).toContain("returning id");
    expect(db.calls[0].query).not.toContain("returning *");
    expect(db.calls[0].values).toEqual(["Maya Rao", "user_1"]);
  });

  it("reads a private tracker title preference for the selected user", async () => {
    db.rowQueue = [[{ tracker_title_preference: "university" }]];
    const { getTrackerTitlePreferenceForUser } = await import("@/lib/db/queries");

    await expect(getTrackerTitlePreferenceForUser("user_1")).resolves.toBe("university");

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("select tracker_title_preference");
    expect(db.calls[0].query).toContain("from users");
    expect(db.calls[0].query).toContain("where id =");
    expect(db.calls[0].values).toEqual(["user_1"]);
    expect(db.deadlineCalls).toEqual(["tracker.title-preference"]);
  });

  it("updates a tracker title preference only for the selected user", async () => {
    db.rowQueue = [[{ id: "user_1" }]];
    const { updateTrackerTitlePreferenceForUser } = await import("@/lib/db/queries");

    await updateTrackerTitlePreferenceForUser("user_1", "university");

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("update users");
    expect(db.calls[0].query).toContain("set tracker_title_preference =");
    expect(db.calls[0].query).toContain("updated_at = now()");
    expect(db.calls[0].query).toContain("where id =");
    expect(db.calls[0].query).toContain("returning id");
    expect(db.calls[0].query).not.toContain("returning *");
    expect(db.calls[0].values).toEqual(["university", "user_1"]);
  });

  it("rejects tracker preference updates for missing users", async () => {
    db.rowQueue = [[]];
    const { updateTrackerTitlePreferenceForUser } = await import("@/lib/db/queries");

    await expect(
      updateTrackerTitlePreferenceForUser("missing_user", "university"),
    ).rejects.toThrow("Unable to update account");
  });

  it("looks up a private password credential with an explicitly mapped public user", async () => {
    db.rowQueue = [[{
      user_id: "user_1",
      username: "maya.chen",
      password_hash: "scrypt-encoded-hash",
      auth_generation: 4,
      credential_created_at: "2026-07-15T12:00:00.000Z",
      credential_updated_at: "2026-07-15T12:00:00.000Z",
      user_name: "Maya Chen",
      user_role: "member",
      user_created_at: "2026-07-15T12:00:00.000Z",
      user_updated_at: "2026-07-15T12:00:00.000Z",
    }]];
    const { findPasswordCredentialByUsername } = await import("@/lib/db/queries");

    await expect(findPasswordCredentialByUsername("maya.chen")).resolves.toMatchObject({
      username: "maya.chen",
      passwordHash: "scrypt-encoded-hash",
      authGeneration: 4,
      user: { id: "user_1", name: "Maya Chen", role: "member" },
    });
    expect(db.calls[0].query).not.toContain("select *");
    expect(db.calls[0].query).toContain("password_credentials.password_hash");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
  });

  it("looks up a private password credential by its owner", async () => {
    db.rowQueue = [[{
      user_id: "user_1",
      username: "maya.chen",
      password_hash: "scrypt-encoded-hash",
      auth_generation: 4,
      credential_created_at: "2026-07-15T12:00:00.000Z",
      credential_updated_at: "2026-07-15T12:00:00.000Z",
      user_name: "Maya Chen",
      user_role: "member",
      user_created_at: "2026-07-15T12:00:00.000Z",
      user_updated_at: "2026-07-15T12:00:00.000Z",
    }]];
    const { findPasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(findPasswordCredentialForUser("user_1")).resolves.toMatchObject({
      userId: "user_1",
      authGeneration: 4,
      username: "maya.chen",
      passwordHash: "scrypt-encoded-hash",
    });
    expect(db.calls[0].query).toContain("password_credentials.user_id =");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
  });

  it("replaces an unchanged password hash and revokes every session transactionally", async () => {
    db.rowQueue = [
      [{ id: "user_1" }],
      [{ user_id: "user_1" }],
      [{ auth_generation: 5 }],
      [],
    ];
    const { replacePasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(replacePasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      currentPasswordHash: "old-hash",
      passwordHash: "new-hash",
    })).resolves.toBe(5);
    expect(db.beginCalls).toBe(1);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[0].query).toContain("auth_generation =");
    expect(db.calls[1].query).toContain("password_hash =");
    expect(db.calls[1].values).toEqual(["new-hash", "user_1", "old-hash"]);
    expect(db.calls[2].query).toContain("auth_generation = auth_generation + 1");
    expect(db.calls[3].query).toContain("delete from sessions");
  });

  it("does not revoke sessions when the optimistic password hash no longer matches", async () => {
    db.rowQueue = [[{ id: "user_1" }], []];
    const { replacePasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(replacePasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 4,
      currentPasswordHash: "stale-hash",
      passwordHash: "new-hash",
    })).resolves.toBeNull();
    expect(db.calls).toHaveLength(2);
    expect(db.calls.some((call) => call.query.includes("delete from sessions"))).toBe(false);
  });

  it("does not replace a password after the account generation changes", async () => {
    db.rowQueue = [[]];
    const { replacePasswordCredentialForUser } = await import("@/lib/db/queries");

    await expect(replacePasswordCredentialForUser({
      userId: "user_1",
      expectedAuthGeneration: 3,
      currentPasswordHash: "old-hash",
      passwordHash: "new-hash",
    })).resolves.toBeNull();
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("auth_generation =");
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls.some((call) => call.query.includes("password_credentials"))).toBe(false);
    expect(db.calls.some((call) => call.query.includes("delete from sessions"))).toBe(false);
  });

  it("does not resolve passkeys or sessions for suspended accounts", async () => {
    db.rowQueue = [[], []];
    const { findPasskeyCredential, findUserBySessionTokenHash } = await import("@/lib/db/queries");

    await expect(findPasskeyCredential("credential-id")).resolves.toBeUndefined();
    await expect(findUserBySessionTokenHash("a".repeat(64))).resolves.toBeUndefined();

    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[1].query).toContain("users.suspended_at is null");
    expect(db.calls[1].query).toContain(
      "sessions.auth_generation = users.auth_generation",
    );
    expect(db.deadlineCalls).toEqual(["auth.session-user"]);
  });

  it("bounds the request-scoped season moderator grant lookup", async () => {
    db.rowQueue = [[{ granted: 1 }]];
    const { userHasSeasonModeratorGrant } = await import("@/lib/db/queries");

    await expect(userHasSeasonModeratorGrant("user_1")).resolves.toBe(true);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("from season_moderators");
    expect(db.calls[0].query).toContain("where user_id =");
    expect(db.deadlineCalls).toEqual(["auth.season-moderator-grant"]);
  });

  it("updates a passkey only when its owner and prior counter still match", async () => {
    db.rowQueue = [[{ credential_id: "credential-id" }], []];
    const { updatePasskeyCredential } = await import("@/lib/db/queries");

    await expect(updatePasskeyCredential({
      credentialId: "credential-id",
      userId: "user_1",
      expectedCounter: 3,
      counter: 4,
      backedUp: true,
    })).resolves.toBe(true);
    await expect(updatePasskeyCredential({
      credentialId: "credential-id",
      userId: "user_1",
      expectedCounter: 3,
      counter: 5,
      backedUp: true,
    })).resolves.toBe(false);

    expect(db.calls[0].query).toContain("last_used_at = now()");
    expect(db.calls[0].query).toContain("user_id =");
    expect(db.calls[0].query).toContain("counter =");
    expect(db.calls[0].query).toContain("returning credential_id");
    expect(db.calls[0].values).toEqual([
      4,
      true,
      "credential-id",
      "user_1",
      3,
    ]);
  });

  it("atomically consumes an unexpired WebAuthn challenge", async () => {
    db.rowQueue = [[makeChallengeRow()]];
    const { consumeWebAuthnChallenge } = await import("@/lib/db/queries");

    await expect(
      consumeWebAuthnChallenge("token-hash", "authentication"),
    ).resolves.toMatchObject({
      challenge: "challenge-value",
      ceremony: "authentication",
      pendingAuthGeneration: null,
      returnTo: "/dashboard",
    });

    expect(db.calls[0].query).toContain("delete from webauthn_challenges");
    expect(db.calls[0].query).toContain("expires_at > now()");
    expect(db.calls[0].query).toContain("returning *");
    expect(db.calls[0].values).toEqual(["token-hash", "authentication"]);
  });

  it("stores WebAuthn challenges with bounded, skip-locked expiry cleanup", async () => {
    db.rowQueue = [[{ token_hash: "token-hash" }]];
    const { storeWebAuthnChallenge } = await import("@/lib/db/queries");

    await storeWebAuthnChallenge({
      tokenHash: "token-hash",
      challenge: "challenge-value",
      ceremony: "registration",
      pendingUserId: "user_1",
      pendingName: "Maya Chen",
      pendingAuthGeneration: 4,
      returnTo: "/dashboard",
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    });

    expect(db.beginCalls).toBe(0);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("insert into webauthn_challenges");
    expect(db.calls[0].query).toContain("pending_auth_generation");
    expect(db.calls[0].query).toContain("users.auth_generation =");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("for share of users");
    expect(db.calls[0].query).toContain("delete from webauthn_challenges");
    expect(db.calls[0].query).toContain("limit");
    expect(db.calls[0].query).toContain("for update skip locked");
  });

  it("creates a session with bounded, skip-locked expiry cleanup", async () => {
    db.rowQueue = [[{ id: "session_1" }]];
    const { createSession } = await import("@/lib/db/queries");

    await expect(createSession({
      userId: "user_1",
      tokenHash: "session-token-hash",
      expectedAuthGeneration: 4,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    })).resolves.toBe(true);

    expect(db.beginCalls).toBe(0);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("delete from sessions");
    expect(db.calls[0].query).toContain("insert into sessions");
    expect(db.calls[0].query).toContain("auth_generation");
    expect(db.calls[0].query).toContain("users.auth_generation =");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("for share of users");
    expect(db.calls[0].query).toContain("for update skip locked");
  });

  it("does not create a session after the account generation changes", async () => {
    db.rowQueue = [[]];
    const { createSession } = await import("@/lib/db/queries");

    await expect(createSession({
      userId: "user_1",
      tokenHash: "stale-session-token-hash",
      expectedAuthGeneration: 3,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    })).resolves.toBe(false);
    expect(db.calls).toHaveLength(1);
  });

  it("resolves active API tokens and throttles last-used writes in one round trip", async () => {
    db.rowQueue = [[makeApiTokenRow()]];
    const { findApiTokenByHash } = await import("@/lib/db/queries");

    await expect(findApiTokenByHash("a".repeat(64))).resolves.toMatchObject({
      id: "token_1",
      tokenKind: "personal",
      scopes: ["tracker:read"],
      user: { id: "user_1", role: "member" },
    });

    expect(db.beginCalls).toBe(0);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("api_tokens.revoked_at is null");
    expect(db.calls[0].query).toContain("api_tokens.expires_at > now()");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("last_used_at < now() - interval '5 minutes'");
    expect(db.calls[0].query).toContain("touched_token");
  });

  it("rechecks account suspension when issuing a personal API token", async () => {
    db.rowQueue = [[makeApiTokenRow()], []];
    const { insertApiToken } = await import("@/lib/db/queries");

    await expect(insertApiToken({
      userId: "user_1",
      name: "CLI token",
      tokenHash: "a".repeat(64),
      tokenPrefix: "isj_test_abcdef",
      scopes: ["jobs:read"],
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    })).resolves.toMatchObject({ id: "token_1", tokenKind: "personal" });

    expect(db.calls[0].query).toContain("from users");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("for share of users");
    expect(db.calls[1].values).toContain("api_token.created");
    expect(db.calls.every((call) => call.transaction)).toBe(true);
  });

  it("lists personal tokens and one representative per OAuth grant family", async () => {
    db.rowQueue = [[
      makeApiTokenRow(),
      makeApiTokenRow({
        id: "token_2",
        token_kind: "oauth_access",
        name: "OAuth: Desktop MCP",
        token_prefix: "isj_oauth_abcdef",
        oauth_client_id: "isj_client_1234567890abcdef",
        oauth_refresh_family_id: "550e8400-e29b-41d4-a716-446655440099",
        resource: "https://isjobs.test/mcp",
      }),
    ]];
    const { listApiTokensForUser } = await import("@/lib/db/queries");

    await expect(listApiTokensForUser("user_1")).resolves.toHaveLength(2);
    expect(db.calls[0].query).toContain("distinct on (credential_key)");
    expect(db.calls[0].query).toContain("oauth_refresh_family_id::text");
    expect(db.calls[0].query).not.toContain("oauth_refresh_tokens");
    expect(db.calls[0].query).not.toContain("token_kind = 'personal'");
  });

  it("lets the owner revoke an entire OAuth grant family", async () => {
    const familyId = "550e8400-e29b-41d4-a716-446655440099";
    db.rowQueue = [[{
      id: "token_2",
      token_kind: "oauth_access",
      oauth_refresh_family_id: familyId,
    }], [], [], []];
    const { revokeApiToken } = await import("@/lib/db/queries");

    await expect(revokeApiToken("token_2", "user_1")).resolves.toBe(true);
    expect(db.calls).toHaveLength(4);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("and user_id =");
    expect(db.calls[1].query).toContain("update oauth_refresh_tokens");
    expect(db.calls[1].query).toContain("and user_id =");
    expect(db.calls[2].query).toContain("update api_tokens");
    expect(db.calls[3].query).toContain("insert into audit_log");
  });

  it("owner-scopes a full tracker update and audits it atomically", async () => {
    db.rowQueue = [
      [makeApplicationRow()],
      [makeApplicationRow({ priority: "high", notes: "Updated" })],
      [],
    ];
    const { updateApplicationForUser } = await import("@/lib/db/queries");

    await expect(
      updateApplicationForUser({
        applicationId: "app_1",
        userId: "user_1",
        patch: { priority: "high", notes: "Updated" },
      }),
    ).resolves.toMatchObject({ priority: "high", notes: "Updated" });

    expect(db.calls).toHaveLength(3);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("and applications.user_id =");
    expect(db.calls[1].query).toContain("and user_id =");
    expect(db.calls[2].query).toContain("insert into audit_log");
  });

  it("persists an external application in its resolved season", async () => {
    const seasonId = "550e8400-e29b-41d4-a716-446655440100";
    db.rowQueue = [[makeApplicationRow()], [], []];
    const { insertApplication } = await import("@/lib/db/queries");

    await expect(
      insertApplication({
        id: "app_1",
        userId: "user_1",
        seasonId,
        externalTitle: "Assistant Professor",
        externalOrganization: "Example University",
        externalUrl: "https://example.edu/job",
        status: "saved",
        priority: "medium",
        deadline: "2026-10-01",
        notes: "",
        auditAction: "application.created",
      }),
    ).resolves.toMatchObject({ seasonSlug: "2026", seasonName: "2026-27 Job Market" });

    expect(db.calls[0].query).toContain("season_id");
    expect(db.calls[0].query).toContain("join seasons");
    expect(db.calls[0].values).toContain(seasonId);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.freshTransactionCalls).toEqual(["tracker.create-application"]);
  });

  it("derives and locks the public job season when creating an application", async () => {
    const jobId = "550e8400-e29b-41d4-a716-446655440002";
    const seasonId = "550e8400-e29b-41d4-a716-446655440100";
    db.rowQueue = [
      [],
      [{ id: jobId, deadline: "2026-10-01", season_id: seasonId }],
      [makeApplicationRow({ job_id: jobId, external_title: "", external_organization: "" })],
      [],
      [],
    ];
    const { ensureApplicationForPublicJob } = await import("@/lib/db/queries");

    await expect(
      ensureApplicationForPublicJob({
        id: "app_1",
        userId: "user_1",
        jobId,
        externalTitle: "",
        externalOrganization: "",
        externalUrl: "",
        status: "saved",
        priority: "medium",
        deadline: "",
        notes: "",
        auditAction: "application.created",
      }),
    ).resolves.toMatchObject({ jobId, seasonSlug: "2026" });

    expect(db.calls[1].query).toContain("select id, deadline, season_id");
    expect(db.calls[1].query).toContain("for share");
    expect(db.calls[2].query).toContain("season_id");
    expect(db.calls[2].values).toContain(seasonId);
  });

  it("refuses to track a public job without a season", async () => {
    const jobId = "550e8400-e29b-41d4-a716-446655440002";
    db.rowQueue = [[], [{ id: jobId, deadline: null, season_id: null }]];
    const { ensureApplicationForPublicJob } = await import("@/lib/db/queries");

    await expect(
      ensureApplicationForPublicJob({
        id: "app_1",
        userId: "user_1",
        jobId,
        externalTitle: "",
        externalOrganization: "",
        externalUrl: "",
        status: "saved",
        priority: "medium",
        deadline: "",
        notes: "",
        auditAction: "application.created",
      }),
    ).rejects.toThrow("Public job has no season");

    expect(db.calls).toHaveLength(2);
    expect(db.calls.some((call) => call.query.includes("insert into applications"))).toBe(false);
  });

  it("selects and maps linked-job status for every owner-scoped application read", async () => {
    const linkedApplication = makeApplicationRow({
      job_id: "job_1",
      job_slug: "assistant-professor-job-1",
      job_position_name: "Assistant Professor",
      job_university: "Example University",
      job_region: "North America",
      job_status: "archived",
    });
    db.rowQueue = [[linkedApplication], [linkedApplication], [linkedApplication]];
    const {
      getApplicationForPublicJob,
      getApplicationForUser,
      listApplicationsForUser,
    } = await import("@/lib/db/queries");

    const byPublicJob = await getApplicationForPublicJob("user_1", "job_1");
    const [fromList] = await listApplicationsForUser("user_1");
    const byId = await getApplicationForUser("app_1", "user_1");

    expect(byPublicJob?.job).toMatchObject({ status: "archived" });
    expect(fromList.job).toMatchObject({ status: "archived" });
    expect(byId?.job).toMatchObject({ status: "archived" });
    expect(db.calls).toHaveLength(3);
    for (const call of db.calls) {
      expect(call.query).toContain("jobs.status as job_status");
      expect(call.query).toContain("applications.user_id =");
    }
    expect(db.deadlineCalls).toEqual([
      "personalization.application-for-job",
      "tracker.applications",
      "tracker.application",
    ]);
  });

  it("filters and paginates tracker applications in SQL", async () => {
    db.rowQueue = [[makeApplicationRow({ status: "interview" })]];
    const { listApplicationsForUser } = await import("@/lib/db/queries");

    await expect(
      listApplicationsForUser("user_1", {
        seasonSlug: "2026",
        statuses: ["interview", "campus_visit"],
        notesPreviewLength: 500,
        limit: 25,
        offset: 50,
      }),
    ).resolves.toHaveLength(1);

    expect(db.calls[0].query).toContain("applications.status = any");
    expect(db.calls[0].query).toContain("seasons.slug =");
    expect(db.calls[0].query).toContain("left(applications.notes");
    expect(db.calls[0].query).not.toContain("applications.*");
    expect(db.calls[0].query).toContain(
      "order by applications.created_at desc, applications.id desc",
    );
    expect(db.calls[0].query).toContain("limit");
    expect(db.calls[0].query).toContain("offset");
    expect(db.calls[0].values).toEqual(
      expect.arrayContaining([
        ["interview", "campus_visit"],
        "2026",
        500,
        25,
        50,
      ]),
    );
    expect(db.deadlineCalls).toEqual(["tracker.applications"]);
  });

  it("uses count-only queries for dashboard totals", async () => {
    db.rowQueue = [[{ count: 7 }], [{ count: 3 }]];
    const { countApplicationsForUser, countSubmittedJobsForUser } = await import("@/lib/db/queries");

    await expect(countApplicationsForUser("user_1")).resolves.toBe(7);
    await expect(countSubmittedJobsForUser("user_1")).resolves.toBe(3);

    expect(db.calls).toHaveLength(2);
    expect(db.calls.every((call) => call.query.includes("count(*)"))).toBe(true);
    expect(db.calls.every((call) => !call.query.includes("join"))).toBe(true);
  });

  it("scopes tracked application pairs to the visible public jobs", async () => {
    db.rowQueue = [[{ job_id: "550e8400-e29b-41d4-a716-446655440002", id: "app_1" }]];
    const { listTrackedPublicApplicationsForUser } = await import("@/lib/db/queries");
    const jobIds = ["550e8400-e29b-41d4-a716-446655440002"];

    await expect(listTrackedPublicApplicationsForUser("user_1", jobIds)).resolves.toEqual([
      { jobId: jobIds[0], applicationId: "app_1" },
    ]);
    expect(db.calls[0].query).toContain("job_id = any");
    expect(db.calls[0].values).toContainEqual(jobIds);
    expect(db.deadlineCalls).toEqual(["personalization.tracked-applications"]);
  });

  it("returns role-aware edit modes for editable public jobs", async () => {
    const ownedJobId = "550e8400-e29b-41d4-a716-446655440002";
    const moderatedJobId = "550e8400-e29b-41d4-a716-446655440003";
    db.rowQueue = [[
      { job_id: ownedJobId, edit_mode: "submission" },
      { job_id: moderatedJobId, edit_mode: "moderation" },
    ]];
    const { listPublicJobEditAccessForUser } = await import("@/lib/db/queries");

    await expect(
      listPublicJobEditAccessForUser("user_1", [ownedJobId, moderatedJobId, ownedJobId]),
    ).resolves.toEqual([
      { jobId: ownedJobId, mode: "submission" },
      { jobId: moderatedJobId, mode: "moderation" },
    ]);

    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("actor.role in ('moderator', 'admin')");
    expect(db.calls[0].query).toContain("jobs.submitted_by = actor.id");
    expect(db.calls[0].query).toContain("from season_moderators");
    expect(db.calls[0].query).toContain("jobs.status = 'published'");
    expect(db.calls[0].query).toContain("jobs.id = any");
    expect(db.calls[0].values).toContain("user_1");
    expect(db.calls[0].values).toContainEqual([ownedJobId, moderatedJobId]);
    expect(db.deadlineCalls).toEqual(["personalization.job-edit-access"]);
  });

  it("skips the edit-access query when there are no visible jobs", async () => {
    const { listPublicJobEditAccessForUser } = await import("@/lib/db/queries");

    await expect(listPublicJobEditAccessForUser("user_1", [])).resolves.toEqual([]);
    expect(db.calls).toHaveLength(0);
    expect(db.deadlineCalls).toHaveLength(0);
  });

  it("distinguishes an empty owned timeline from a missing application in one query", async () => {
    db.rowQueue = [[{ id: null, owner_application_id: "app_1" }], []];
    const { listOwnedApplicationEvents } = await import("@/lib/db/queries");

    await expect(
      listOwnedApplicationEvents("app_1", "user_1", { limit: 20, offset: 0 }),
    ).resolves.toEqual([]);
    await expect(
      listOwnedApplicationEvents("missing", "user_1", { limit: 20, offset: 0 }),
    ).resolves.toBeUndefined();

    expect(db.calls[0].query).toContain("left join lateral");
    expect(db.calls[0].query).toContain("applications.user_id =");
    expect(db.calls[0].query).toContain(
      "order by application_events.occurred_at desc, application_events.id desc",
    );
    expect(db.deadlineCalls).toEqual([
      "tracker.owned-application-events",
      "tracker.owned-application-events",
    ]);
  });

  it("checks tracker ownership before inserting an event", async () => {
    db.rowQueue = [
      [{ id: "app_1" }],
      [makeApplicationEventRow()],
      [],
    ];
    const { insertApplicationEventForUser } = await import("@/lib/db/queries");

    await expect(
      insertApplicationEventForUser({
        applicationId: "app_1",
        userId: "user_1",
        event: { eventType: "note", body: "Follow up" },
      }),
    ).resolves.toMatchObject({ applicationId: "app_1", eventType: "note" });

    expect(db.calls[0].query).toContain("and user_id =");
    expect(db.calls[1].query).toContain("insert into application_events");
    expect(db.calls[2].query).toContain("insert into audit_log");
  });

  it("rotates a refresh token and access token in one transaction", async () => {
    db.rowQueue = [[makeRefreshTokenRow()], [], [], []];
    const { rotateOAuthRefreshToken } = await import("@/lib/db/queries");

    await expect(
      rotateOAuthRefreshToken({
        currentTokenHash: "a".repeat(64),
        clientId: "isj_client_1234567890abcdef",
        requestedScopes: ["tracker:read"],
        requestedResource: "https://isjobs.test/mcp",
        accessTokenHash: "b".repeat(64),
        accessTokenPrefix: "isj_oauth_abcdef",
        accessExpiresAt: new Date("2099-01-01T01:00:00.000Z"),
        refreshTokenHash: "c".repeat(64),
        refreshExpiresAt: new Date("2099-02-01T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ familyId: "550e8400-e29b-41d4-a716-446655440099" });

    expect(db.calls).toHaveLength(4);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[1].query).toContain("replaced_by_hash");
    expect(db.calls[2].query).toContain("insert into api_tokens");
    expect(db.calls[3].query).toContain("insert into oauth_refresh_tokens");
  });

  it("stores OAuth authorization codes with bounded, skip-locked expiry cleanup", async () => {
    db.rowQueue = [[{ code_hash: "a".repeat(64) }]];
    const { insertOAuthAuthorizationCode } = await import("@/lib/db/queries");

    await insertOAuthAuthorizationCode({
      codeHash: "a".repeat(64),
      clientId: "isj_client_1234567890abcdef",
      userId: "user_1",
      redirectUri: "http://127.0.0.1/callback",
      codeChallenge: "b".repeat(43),
      scopes: ["tracker:read"],
      resource: "https://isjobs.test/mcp",
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    });

    expect(db.beginCalls).toBe(0);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].query).toContain("insert into oauth_authorization_codes");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("for share of users");
    expect(db.calls[0].query).toContain("delete from oauth_authorization_codes");
    expect(db.calls[0].query).toContain("limit");
    expect(db.calls[0].query).toContain("for update skip locked");
  });

  it("validates and consumes an authorization code atomically with token issuance", async () => {
    db.rowQueue = [[makeAuthorizationCodeRow()], [], []];
    const { exchangeOAuthAuthorizationCode } = await import("@/lib/db/queries");

    await expect(
      exchangeOAuthAuthorizationCode({
        codeHash: "a".repeat(64),
        clientId: "isj_client_1234567890abcdef",
        clientName: "x".repeat(100),
        redirectUri: "http://127.0.0.1:4321/callback",
        codeChallenge: "b".repeat(43),
        requestedResource: "https://isjobs.test/mcp",
        accessTokenHash: "c".repeat(64),
        accessTokenPrefix: "isj_oauth_abcdef",
        accessExpiresAt: new Date("2099-01-01T01:00:00.000Z"),
        refreshTokenHash: "d".repeat(64),
        refreshFamilyId: "550e8400-e29b-41d4-a716-446655440099",
        refreshExpiresAt: new Date("2099-02-01T00:00:00.000Z"),
      }),
    ).resolves.toMatchObject({ userId: "user_1", scopes: ["tracker:read"] });

    expect(db.beginCalls).toBe(1);
    expect(db.calls).toHaveLength(3);
    expect(db.calls.every((call) => call.transaction)).toBe(true);
    expect(db.calls[0].query).toContain("delete from oauth_authorization_codes");
    expect(db.calls[0].query).toContain("code_challenge =");
    expect(db.calls[0].query).toContain("expires_at > now()");
    expect(db.calls[0].query).toContain("users.suspended_at is null");
    expect(db.calls[0].query).toContain("for update of oauth_authorization_codes");
    expect(db.calls[0].query).toContain("for share of users");
    expect(db.calls[1].query).toContain("insert into api_tokens");
    expect(db.calls[1].values).toContain(`OAuth: ${"x".repeat(93)}`);
    expect(db.calls[2].query).toContain("insert into oauth_refresh_tokens");
  });

  it("revoking an OAuth access token revokes its refresh family", async () => {
    const familyId = "550e8400-e29b-41d4-a716-446655440099";
    db.rowQueue = [
      [{ id: "token_1", token_kind: "oauth_access", oauth_refresh_family_id: familyId }],
      [],
      [],
    ];
    const { revokeApiTokenByHash } = await import("@/lib/db/queries");

    await expect(
      revokeApiTokenByHash("a".repeat(64), "isj_client_1234567890abcdef"),
    ).resolves.toBe(true);

    expect(db.calls).toHaveLength(3);
    expect(db.calls[0].query).toContain("for update");
    expect(db.calls[0].query).toContain("oauth_client_id =");
    expect(db.calls[1].query).toContain("update oauth_refresh_tokens");
    expect(db.calls[1].values).toContain(familyId);
    expect(db.calls[2].query).toContain("update api_tokens");
    expect(db.calls[2].values).toContain(familyId);
  });
});

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user_1",
    name: "Season Moderator",
    role: "member" as const,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "user_1",
    name: "Maya Chen",
    role: "member",
    created_at: "2026-05-01T00:00:00.000Z",
    updated_at: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeChallengeRow(overrides: Record<string, unknown> = {}) {
  return {
    token_hash: "token-hash",
    challenge: "challenge-value",
    ceremony: "authentication",
    pending_user_id: null,
    pending_name: null,
    pending_auth_generation: null,
    return_to: "/dashboard",
    expires_at: "2026-07-13T12:05:00.000Z",
    created_at: "2026-07-13T12:00:00.000Z",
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
    application_url: "https://apply.example.edu/jobs/1",
    canonical_url: "https://example.edu/jobs/1",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-01",
    deadline_is_priority: false,
    posted_on: "2026-07-15",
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

function makeJobSubmission(overrides: Partial<JobSubmissionResult> = {}): JobSubmissionResult {
  return {
    id: "job_new",
    slug: "assistant-professor-information-systems-job-new",
    positionName: "Assistant Professor in Information Systems",
    seasonId: "season_2026",
    universityId: "university_1",
    university: "University of Minnesota",
    schoolDepartment: "Carlson School of Management",
    url: "https://example.edu/jobs/new",
    applicationUrl: "https://apply.example.edu/jobs/new",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-15",
    region: "North America",
    status: "pending",
    submittedBy: "user_1",
    submitterAnonymous: false,
    auditAction: "job.submitted",
    ...overrides,
  };
}

function makeUniversityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "university_1",
    name: "University of Minnesota",
    slug: "university-of-minnesota",
    website: "https://umn.edu",
    city: "Minneapolis",
    state_province: "Minnesota",
    country: "United States",
    region: "North America",
    created_at: "2026-05-01T00:00:00.000Z",
    updated_at: "2026-05-01T00:00:00.000Z",
    matched_alias: null,
    ...overrides,
  };
}

function makeUniversityDirectoryRow(overrides: Record<string, unknown> = {}) {
  return {
    ...makeUniversityRow(),
    published_job_count: 4,
    published_season_count: 2,
    profile_updated_at: "2026-08-29T00:00:00.000Z",
    research_scheme: "carnegie_research",
    research_edition_year: 2025,
    research_code: "R1",
    research_label: "Research 1",
    research_source_name: "carnegie_classifications",
    research_source_url: "https://carnegie.example/data",
    research_published_on: "2025-10-10",
    research_retrieved_on: "2026-08-29",
    research_license: "CC BY-NC-SA 4.0",
    institutional_scheme: "carnegie_institutional",
    institutional_edition_year: 2025,
    institutional_code: "21",
    institutional_label: "Mixed Undergraduate/Graduate-Doctorate Large",
    institutional_source_name: "carnegie_classifications",
    institutional_source_url: "https://carnegie.example/data",
    institutional_published_on: "2025-10-10",
    institutional_retrieved_on: "2026-08-29",
    institutional_license: "CC BY-NC-SA 4.0",
    total_count: 1,
    ...overrides,
  };
}

function makeApplicationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "app_1",
    user_id: "user_1",
    job_id: null,
    season_slug: "2026",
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

function makeApplicationEventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "event_1",
    application_id: "app_1",
    user_id: "user_1",
    event_type: "note",
    body: "Follow up",
    occurred_at: "2026-07-14T00:00:00.000Z",
    ...overrides,
  };
}

function makeApiTokenRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "token_1",
    user_id: "user_1",
    name: "CLI",
    token_prefix: "isj_pat_abcdefgh",
    token_kind: "personal",
    scopes: ["tracker:read"],
    oauth_client_id: null,
    resource: null,
    expires_at: "2099-01-01T00:00:00.000Z",
    last_used_at: null,
    revoked_at: null,
    created_at: "2026-07-14T00:00:00.000Z",
    user_name: "Maya Chen",
    user_role: "member",
    user_created_at: "2026-05-01T00:00:00.000Z",
    user_updated_at: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRefreshTokenRow(overrides: Record<string, unknown> = {}) {
  return {
    token_hash: "a".repeat(64),
    family_id: "550e8400-e29b-41d4-a716-446655440099",
    client_id: "isj_client_1234567890abcdef",
    client_name: "MCP client",
    user_id: "user_1",
    scopes: ["tracker:read", "tracker:write"],
    resource: "https://isjobs.test/mcp",
    expires_at: "2099-02-01T00:00:00.000Z",
    revoked_at: null,
    replaced_by_hash: null,
    created_at: "2026-07-14T00:00:00.000Z",
    ...overrides,
  };
}

function makeAuthorizationCodeRow(overrides: Record<string, unknown> = {}) {
  return {
    code_hash: "a".repeat(64),
    client_id: "isj_client_1234567890abcdef",
    user_id: "user_1",
    redirect_uri: "http://127.0.0.1:4321/callback",
    code_challenge: "b".repeat(43),
    scopes: ["tracker:read"],
    resource: "https://isjobs.test/mcp",
    expires_at: "2099-01-01T00:00:00.000Z",
    created_at: "2026-07-14T00:00:00.000Z",
    ...overrides,
  };
}

function extractRuntimeSearchExpression(query: string): string {
  const start = query.indexOf("to_tsvector(");
  const end = query.indexOf(") @@ websearch_to_tsquery", start);
  if (start < 0 || end < 0) {
    throw new Error("Runtime full-text search expression was not found");
  }
  return query.slice(start, end + 1);
}

function extractIndexedSearchExpression(migration: string): string {
  const start = migration.indexOf("to_tsvector(");
  const end = migration.lastIndexOf("\n);");
  if (start < 0 || end < 0) {
    throw new Error("Indexed full-text search expression was not found");
  }
  return migration.slice(start, end).trim();
}

function normalizeSearchExpression(expression: string): string {
  return expression.replace(/\s+/g, " ").trim();
}

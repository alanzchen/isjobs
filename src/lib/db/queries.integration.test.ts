import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getSql } from "@/lib/db/client";
import { insertJobSubmission, moderateJob, moveApplicationStatus } from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import type { JobSubmissionResult } from "@/lib/workflows";

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const integrationDescribe = runIntegration ? describe : describe.skip;
const runId = randomUUID();
const actorId = randomUUID();
const matchingSeasonId = randomUUID();
const otherSeasonId = randomUUID();
const matchingJobId = randomUUID();
const otherJobId = randomUUID();
const rollbackJobId = randomUUID();
const applicationId = randomUUID();

const actor: PublicUser = {
  id: actorId,
  name: "Integration Moderator",
  email: `moderator-${runId}@example.test`,
  role: "member",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

integrationDescribe("database authorization and transaction integration", () => {
  let sql: ReturnType<typeof getSql>;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    sql = getSql();
    await sql.begin(async (transaction) => {
      await transaction`
        insert into users (id, name, email, password_hash, role)
        values (${actorId}, ${actor.name}, ${actor.email}, 'integration-only', 'member')
      `;
      await transaction`
        insert into seasons (id, slug, name, starts_on, ends_on)
        values
          (${matchingSeasonId}, ${`integration-${runId}-a`}, 'Integration A', '2026-06-01', '2027-05-31'),
          (${otherSeasonId}, ${`integration-${runId}-b`}, 'Integration B', '2026-06-01', '2027-05-31')
      `;
      await transaction`
        insert into season_moderators (season_id, user_id)
        values (${matchingSeasonId}, ${actorId})
      `;
      await transaction`
        insert into jobs (
          id, slug, position_name, season_id, university, school_department,
          url, canonical_url, job_types, tenure_track, region, status
        )
        values
          (
            ${matchingJobId}, ${`integration-${runId}-matching`}, 'Matching job', ${matchingSeasonId},
            'Integration University', '', ${`https://example.test/${runId}/matching`},
            ${`https://example.test/${runId}/matching`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${otherJobId}, ${`integration-${runId}-other`}, 'Other job', ${otherSeasonId},
            'Integration University', '', ${`https://example.test/${runId}/other`},
            ${`https://example.test/${runId}/other`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${rollbackJobId}, ${`integration-${runId}-rollback`}, 'Rollback job', ${matchingSeasonId},
            'Integration University', '', ${`https://example.test/${runId}/rollback`},
            ${`https://example.test/${runId}/rollback`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          )
      `;
      await transaction`
        insert into applications (
          id, user_id, external_title, external_organization, status, priority
        )
        values (${applicationId}, ${actorId}, 'Integration application', 'Integration University', 'saved', 'medium')
      `;
    });
  });

  afterAll(async () => {
    if (!sql) {
      return;
    }
    await sql.begin(async (transaction) => {
      await transaction`delete from audit_log where actor_id = ${actorId}`;
      await transaction`delete from application_events where user_id = ${actorId}`;
      await transaction`delete from applications where user_id = ${actorId}`;
      await transaction`
        delete from jobs
        where id in (${matchingJobId}, ${otherJobId}, ${rollbackJobId})
          or slug in (
            ${`integration-${runId}-submission-a`},
            ${`integration-${runId}-submission-b`}
          )
      `;
      await transaction`delete from seasons where id in (${matchingSeasonId}, ${otherSeasonId})`;
      await transaction`delete from users where id = ${actorId}`;
    });
    await sql.end({ timeout: 1 });
  });

  it("limits a season moderator to jobs in the granted season", async () => {
    await expect(
      moderateJob({ action: "approve", actor, jobId: otherJobId }),
    ).rejects.toThrow("Unable to moderate this job");

    const [otherJob] = await sql`select status from jobs where id = ${otherJobId}`;
    expect(otherJob.status).toBe("pending");

    await expect(
      moderateJob({ action: "approve", actor, jobId: matchingJobId }),
    ).resolves.toBeUndefined();

    const [matchingJob] = await sql`select status from jobs where id = ${matchingJobId}`;
    const [auditCount] = await sql`
      select count(*)::integer as count
      from audit_log
      where actor_id = ${actorId} and entity_id = ${matchingJobId}
    `;
    expect(matchingJob.status).toBe("published");
    expect(auditCount.count).toBe(1);
  });

  it("rolls back moderation state when its audit write fails", async () => {
    await sql`alter table audit_log rename to audit_log_integration_hold`;
    try {
      await expect(
        moderateJob({ action: "approve", actor, jobId: rollbackJobId }),
      ).rejects.toThrow();
    } finally {
      await sql`alter table audit_log_integration_hold rename to audit_log`;
    }

    const [job] = await sql`select status from jobs where id = ${rollbackJobId}`;
    expect(job.status).toBe("pending");
  });

  it("serializes concurrent application moves and records both transitions", async () => {
    await Promise.all([
      moveApplicationStatus({
        applicationId,
        userId: actorId,
        requestedStatus: "applied",
      }),
      moveApplicationStatus({
        applicationId,
        userId: actorId,
        requestedStatus: "interview",
      }),
    ]);

    const [application] = await sql`select status from applications where id = ${applicationId}`;
    const [eventCount] = await sql`
      select count(*)::integer as count
      from application_events
      where application_id = ${applicationId} and event_type = 'status_changed'
    `;
    expect(["applied", "interview"]).toContain(application.status);
    expect(eventCount.count).toBe(2);
  });

  it("serializes concurrent duplicate submissions within one season", async () => {
    const baseUrl = `https://example.test/${runId}/concurrent-submission`;
    const results = await Promise.allSettled([
      insertJobSubmission(
        makeJobSubmission({
          slug: `integration-${runId}-submission-a`,
          positionName: "Concurrent position A",
          university: "Concurrent University A",
          schoolDepartment: "Concurrent Department A",
          url: `${baseUrl}?utm_source=a`,
        }),
      ),
      insertJobSubmission(
        makeJobSubmission({
          slug: `integration-${runId}-submission-b`,
          positionName: "Concurrent position B",
          university: "Concurrent University B",
          schoolDepartment: "Concurrent Department B",
          url: `${baseUrl}?utm_source=b`,
        }),
      ),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.reason).toBeInstanceOf(Error);
    expect((rejected?.reason as Error).message).toBe(
      "This job appears to already exist in the public database",
    );

    const insertedRows = await sql`
      select id
      from jobs
      where slug in (
        ${`integration-${runId}-submission-a`},
        ${`integration-${runId}-submission-b`}
      )
    `;
    expect(insertedRows).toHaveLength(1);
  });
});

function makeJobSubmission(overrides: Partial<JobSubmissionResult>): JobSubmissionResult {
  return {
    id: randomUUID(),
    slug: `integration-${runId}-submission`,
    positionName: "Concurrent position",
    seasonId: matchingSeasonId,
    universityId: null,
    university: "Concurrent University",
    schoolDepartment: "Concurrent Department",
    url: `https://example.test/${runId}/concurrent-submission`,
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    region: "North America",
    status: "pending",
    submittedBy: actorId,
    submitterAnonymous: false,
    auditAction: "job.submitted",
    ...overrides,
  };
}

function assertDisposableTestDatabase() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL is required for database integration tests");
  }
  const url = new URL(rawUrl);
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  const loopback = new Set(["127.0.0.1", "::1", "localhost"]);
  if (!loopback.has(url.hostname) || !databaseName.endsWith("_test")) {
    throw new Error("Database integration tests require a loopback database ending in _test");
  }
}

import { randomUUID } from "node:crypto";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeNodeDatabasePools } from "@/lib/db/client";
import {
  moveApplicationStatus,
  updateApplicationForUser,
  updateApplicationStatus,
} from "@/lib/db/queries";

const integrationDescribe = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;

integrationDescribe("tracker update intent", () => {
  let sql: postgres.Sql;
  const userId = randomUUID();
  const seasonId = randomUUID();
  const applicationIds: string[] = [];

  beforeAll(async () => {
    assertDisposableTestDatabase();
    sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
    await sql`insert into users (id, name) values (${userId}, 'Synthetic tracker update user')`;
    // Reuse an existing migrated season, or create a synthetic one when the
    // disposable database has no fixtures. This suite never rewrites a season.
    const [season] = await sql`select id from seasons order by slug limit 1`;
    if (!season) {
      await sql`
        insert into seasons (id, slug, name, starts_on, ends_on)
        values (${seasonId}, '7801', 'Synthetic tracker update season', '7801-06-01', '7802-05-31')
      `;
    }
  });

  afterAll(async () => {
    if (!sql) return;
    await sql`delete from audit_log where entity_id = any(${applicationIds}::uuid[])`;
    await sql`delete from users where id = ${userId}`;
    await sql`delete from seasons where id = ${seasonId}`;
    await closeNodeDatabasePools();
    await sql.end();
  });

  async function createApplication(status: "applied" | "offer" = "applied") {
    const id = randomUUID();
    applicationIds.push(id);
    const [season] = await sql`select id from seasons order by slug limit 1`;
    const [application] = await sql`
      insert into applications (id, user_id, season_id, external_title, status, updated_at)
      values (
        ${id}, ${userId}, ${season.id}, 'Synthetic tracker opportunity', ${status},
        '2026-01-01T00:00:00Z'
      )
      returning id, updated_at
    `;
    return { id: String(application.id), updatedAt: application.updated_at.toISOString() };
  }

  it("appends a note from an old form without reverting a newer status", async () => {
    const application = await createApplication();
    await moveApplicationStatus({
      applicationId: application.id,
      userId,
      requestedStatus: "offer",
    });

    await updateApplicationStatus({
      applicationId: application.id,
      userId,
      expectedUpdatedAt: application.updatedAt,
      note: "Synthetic follow-up from the older tab",
    });

    const [current] = await sql`select status, notes from applications where id = ${application.id}`;
    expect(current).toMatchObject({
      status: "offer",
      notes: "Synthetic follow-up from the older tab",
    });
    const events = await sql`
      select event_type, body from application_events where application_id = ${application.id}
      order by occurred_at, id
    `;
    expect(events).toHaveLength(2);
    expect(events.filter((event) => event.event_type === "note")).toEqual([
      { event_type: "note", body: "Synthetic follow-up from the older tab" },
    ]);
    expect(events.filter((event) => event.event_type === "status_changed")).toHaveLength(1);
  });

  it("rejects a stale explicit status correction without writing its note or history", async () => {
    const application = await createApplication();
    await moveApplicationStatus({ applicationId: application.id, userId, requestedStatus: "offer" });

    await expect(updateApplicationStatus({
      applicationId: application.id,
      userId,
      expectedUpdatedAt: application.updatedAt,
      requestedStatus: "interview",
      note: "This stale correction must not be committed",
    })).rejects.toThrow("Application changed before this update completed");

    const [current] = await sql`select status, notes from applications where id = ${application.id}`;
    expect(current).toMatchObject({ status: "offer", notes: "" });
    const [events] = await sql`
      select count(*)::integer as count from application_events where application_id = ${application.id}
    `;
    const [audits] = await sql`
      select count(*)::integer as count from audit_log where entity_id = ${application.id}
    `;
    expect(events.count).toBe(1);
    expect(audits.count).toBe(1);
  });

  it("preserves an intentional backward correction based on the current form", async () => {
    const application = await createApplication("offer");
    await updateApplicationStatus({
      applicationId: application.id,
      userId,
      expectedUpdatedAt: application.updatedAt,
      requestedStatus: "applied",
      note: "Corrected an accidental offer status",
    });

    const [current] = await sql`select status from applications where id = ${application.id}`;
    expect(current.status).toBe("applied");
    const [event] = await sql`
      select event_type, body from application_events where application_id = ${application.id}
    `;
    expect(event.event_type).toBe("status_changed");
    expect(event.body).toContain("offer");
    expect(event.body).toContain("applied");
  });

  it("commits only one of two competing explicit corrections from the same snapshot", async () => {
    const application = await createApplication();
    const outcomes = await Promise.allSettled([
      updateApplicationStatus({
        applicationId: application.id,
        userId,
        expectedUpdatedAt: application.updatedAt,
        requestedStatus: "offer",
        note: "First competing correction",
      }),
      updateApplicationStatus({
        applicationId: application.id,
        userId,
        expectedUpdatedAt: application.updatedAt,
        requestedStatus: "interview",
        note: "Second competing correction",
      }),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === "rejected");
    expect(rejected?.status === "rejected" && rejected.reason.message).toBe(
      "Application changed before this update completed",
    );
    const [events] = await sql`
      select count(*)::integer as count from application_events where application_id = ${application.id}
    `;
    expect(events.count).toBe(1);
  });

  it("rejects a stale correction when the preceding move shares its visible millisecond", async () => {
    const application = await createApplication();
    const observer = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
    let move: Promise<void> | undefined;
    let observedVersion = "";
    try {
      await sql.begin(async (transaction) => {
        await transaction`select id from applications where id = ${application.id} for update`;
        move = moveApplicationStatus({ applicationId: application.id, userId, requestedStatus: "offer" });
        // The blocked move's now() is fixed at transaction start. Set the
        // observed row to exactly that millisecond before releasing its lock:
        // plain updated_at=now() would preserve the stale form's JSON token.
        let transactionStartedAt: Date | undefined;
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const [blocked] = await observer`
            select xact_start from pg_stat_activity
            where datname = current_database()
              and wait_event_type = 'Lock'
              and query like '%for update of applications%'
          `;
          if (blocked) {
            transactionStartedAt = blocked.xact_start;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (!transactionStartedAt) throw new Error("Tracker move never reached its row lock");
        observedVersion = transactionStartedAt.toISOString();
        await transaction`
          update applications set updated_at = ${observedVersion}::timestamptz
          where id = ${application.id}
        `;
      });
      await move;

      await expect(updateApplicationStatus({
        applicationId: application.id,
        userId,
        expectedUpdatedAt: observedVersion,
        requestedStatus: "applied",
        note: "The same-millisecond stale correction must fail",
      })).rejects.toThrow("Application changed before this update completed");
      const [current] = await sql`select status from applications where id = ${application.id}`;
      expect(current.status).toBe("offer");
    } finally {
      await move;
      await observer.end();
    }
  });

  it("advances the visible version across rapid REST, board, and note edits", async () => {
    const application = await createApplication();
    // A future, sub-millisecond database timestamp deterministically models
    // multiple writes whose wall-clock times cannot advance the visible token.
    await sql`
      update applications set updated_at = '2099-01-01T00:00:00.000100Z'
      where id = ${application.id}
    `;
    const snapshot = "2099-01-01T00:00:00.000Z";

    const patched = await updateApplicationForUser({
      applicationId: application.id,
      userId,
      patch: { status: "interview" },
    });
    expect(patched?.updatedAt).toBe("2099-01-01T00:00:00.001Z");
    await moveApplicationStatus({ applicationId: application.id, userId, requestedStatus: "offer" });
    await updateApplicationStatus({
      applicationId: application.id,
      userId,
      expectedUpdatedAt: snapshot,
      note: "An independent note from the original snapshot",
    });
    const [current] = await sql`select updated_at from applications where id = ${application.id}`;
    expect(current.updated_at.toISOString()).toBe("2099-01-01T00:00:00.003Z");

    await expect(updateApplicationStatus({
      applicationId: application.id,
      userId,
      expectedUpdatedAt: snapshot,
      requestedStatus: "applied",
      note: "Must reject the original snapshot after rapid updates",
    })).rejects.toThrow("Application changed before this update completed");
  });

  it("keeps note-only commands owner-scoped", async () => {
    const application = await createApplication();
    await expect(updateApplicationStatus({
      applicationId: application.id,
      userId: randomUUID(),
      expectedUpdatedAt: application.updatedAt,
      note: "Not the owner's note",
    })).rejects.toThrow("Application not found");
    const [events] = await sql`
      select count(*)::integer as count from application_events where application_id = ${application.id}
    `;
    expect(events.count).toBe(0);
  });
});


function assertDisposableTestDatabase(rawUrl = process.env.DATABASE_URL): void {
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

describe("tracker integration database safety", () => {
  it.each([
    "postgres://synthetic:synthetic@database.example.test/isjobs_test",
    "postgres://synthetic:synthetic@127.0.0.1/isjobs_production",
  ])("rejects an unsafe database before opening connections: %s", (databaseUrl) => {
    expect(() => assertDisposableTestDatabase(databaseUrl)).toThrow(
      "Database integration tests require a loopback database ending in _test",
    );
  });
});

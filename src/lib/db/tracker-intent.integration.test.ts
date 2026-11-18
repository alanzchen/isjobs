import { randomUUID } from "node:crypto";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeNodeDatabasePools } from "@/lib/db/client";
import {
  moveApplicationStatus,
  updateApplicationStatus,
} from "@/lib/db/queries";

const integrationDescribe = process.env.RUN_DB_INTEGRATION === "1" ? describe : describe.skip;

integrationDescribe("tracker update intent", () => {
  let sql: postgres.Sql;
  const userId = randomUUID();
  const seasonId = randomUUID();
  const applicationIds: string[] = [];

  beforeAll(async () => {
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

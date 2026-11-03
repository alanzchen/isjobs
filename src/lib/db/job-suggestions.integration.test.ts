import { createHash, randomUUID } from "node:crypto";

import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { ApiPrincipal } from "@/lib/api-auth";
import {
  insertApiToken,
  moderateJob,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import type { JobSuggestionChanges } from "@/lib/job-suggestions";
import {
  listPendingJobEditSuggestionsForModerator,
  reviewJobEditSuggestion,
  submitJobEditSuggestion,
} from "@/lib/services/job-suggestions";

// Exercise the database implementation while emulating Next's post-response cleanup.
const requestTasks = vi.hoisted(() => [] as Array<Promise<unknown> | (() => Promise<unknown>)>);
vi.mock("next/server", () => ({ after: (task: (typeof requestTasks)[number]) => requestTasks.push(task) }));
afterEach(async () => {
  await Promise.all(requestTasks.splice(0).map((task) => typeof task === "function" ? task() : task));
});

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const integrationDescribe = runIntegration ? describe : describe.skip;
const runId = randomUUID();
const runToken = runId.replaceAll("-", "");
const seasonYear =
  1000 + (Number.parseInt(runToken.slice(0, 4), 16) % 8997);
const grantedSeasonSlug = String(seasonYear);
const outsideSeasonSlug = String(seasonYear + 1);
const grantedSeasonId = randomUUID();
const outsideSeasonId = randomUUID();
const agentUserId = randomUUID();
const moderatorUserId = randomUUID();
const idempotencyJobId = randomUUID();
const quotaJobId = randomUUID();
const visibilityJobId = randomUUID();
const outsideJobId = randomUUID();
const acceptanceJobId = randomUUID();
const conflictJobId = randomUUID();
const declineJobId = randomUUID();
const archiveJobId = randomUUID();
const concurrentReviewJobId = randomUUID();
const rollbackJobId = randomUUID();
const rollbackBlockerJobId = randomUUID();
const catalogDriftJobId = randomUUID();
const catalogSourceUniversityId = randomUUID();
const catalogTargetUniversityId = randomUUID();
const catalogSourceUniversityName = `Synthetic Catalog Source ${runToken.slice(0, 12)}`;
const catalogTargetUniversityName = `Synthetic Catalog Target ${runToken.slice(0, 12)}`;

const jobFixtures = {
  idempotency: {
    id: idempotencyJobId,
    slug: `suggestion-${runId}-idempotency`,
    positionName: "Synthetic idempotency role",
    department: "Synthetic department",
  },
  quota: {
    id: quotaJobId,
    slug: `suggestion-${runId}-quota`,
    positionName: "Synthetic quota role",
    department: "Synthetic department",
  },
  visibility: {
    id: visibilityJobId,
    slug: `suggestion-${runId}-visibility`,
    positionName: "Synthetic visible role",
    department: "Synthetic department",
  },
  outside: {
    id: outsideJobId,
    slug: `suggestion-${runId}-outside`,
    positionName: "Synthetic outside role",
    department: "Synthetic department",
  },
  acceptance: {
    id: acceptanceJobId,
    slug: `suggestion-${runId}-acceptance`,
    positionName: "Synthetic acceptance role",
    department: "Original synthetic department",
  },
  conflict: {
    id: conflictJobId,
    slug: `suggestion-${runId}-conflict`,
    positionName: "Synthetic conflict role",
    department: "Synthetic department",
  },
  decline: {
    id: declineJobId,
    slug: `suggestion-${runId}-decline`,
    positionName: "Synthetic decline role",
    department: "Synthetic department",
  },
  archive: {
    id: archiveJobId,
    slug: `suggestion-${runId}-archive`,
    positionName: "Synthetic archive role",
    department: "Synthetic department",
  },
  concurrentReview: {
    id: concurrentReviewJobId,
    slug: `suggestion-${runId}-concurrent-review`,
    positionName: "Synthetic concurrent review role",
    department: "Synthetic department",
  },
  rollback: {
    id: rollbackJobId,
    slug: `suggestion-${runId}-rollback`,
    positionName: "Synthetic rollback role",
    department: "Synthetic rollback department",
  },
  rollbackBlocker: {
    id: rollbackBlockerJobId,
    slug: `suggestion-${runId}-rollback-blocker`,
    positionName: "Synthetic rollback blocker role",
    department: "Synthetic blocker department",
  },
  catalogDrift: {
    id: catalogDriftJobId,
    slug: `suggestion-${runId}-catalog-drift`,
    positionName: "Synthetic catalog drift role",
    department: "Synthetic catalog department",
  },
} as const;

const agentUser: PublicUser = {
  id: agentUserId,
  name: "Synthetic Suggestion Agent Owner",
  role: "member",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const seasonModerator: PublicUser = {
  id: moderatorUserId,
  name: "Synthetic Season Moderator",
  role: "member",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

integrationDescribe("AI job edit suggestion persistence", () => {
  let sql: postgres.Sql;
  let suggestionPrincipal: ApiPrincipal;
  let quotaPrincipal: ApiPrincipal;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
    await sql.begin(async (transaction) => {
      await transaction`
        insert into users (id, name, role)
        values
          (${agentUserId}, ${agentUser.name}, 'member'),
          (${moderatorUserId}, ${seasonModerator.name}, 'member')
      `;
      await transaction`
        insert into seasons (id, slug, name, starts_on, ends_on)
        values
          (
            ${grantedSeasonId},
            ${grantedSeasonSlug},
            'Synthetic suggestion season',
            ${`${grantedSeasonSlug}-06-01`},
            ${`${outsideSeasonSlug}-05-31`}
          ),
          (
            ${outsideSeasonId},
            ${outsideSeasonSlug},
            'Synthetic outside season',
            ${`${outsideSeasonSlug}-06-01`},
            ${`${seasonYear + 2}-05-31`}
          )
      `;
      await transaction`
        insert into season_moderators (season_id, user_id)
        values (${grantedSeasonId}, ${moderatorUserId})
      `;
      await transaction`
        insert into universities (
          id,
          name,
          slug,
          city,
          country,
          region
        )
        values
          (
            ${catalogSourceUniversityId},
            ${catalogSourceUniversityName},
            ${`suggestion-source-${runToken}`},
            'Synthetic City',
            'Synthetic Country',
            'North America'
          ),
          (
            ${catalogTargetUniversityId},
            ${catalogTargetUniversityName},
            ${`suggestion-target-${runToken}`},
            'Synthetic City',
            'Synthetic Country',
            'Europe'
          )
      `;
      await transaction`
        insert into jobs (
          id,
          slug,
          position_name,
          season_id,
          university,
          school_department,
          url,
          canonical_url,
          job_types,
          tenure_track,
          region,
          status
        )
        values
          (
            ${jobFixtures.idempotency.id},
            ${jobFixtures.idempotency.slug},
            ${jobFixtures.idempotency.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.idempotency.department},
            ${jobUrl("idempotency")},
            ${jobUrl("idempotency")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.quota.id},
            ${jobFixtures.quota.slug},
            ${jobFixtures.quota.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.quota.department},
            ${jobUrl("quota")},
            ${jobUrl("quota")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.visibility.id},
            ${jobFixtures.visibility.slug},
            ${jobFixtures.visibility.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.visibility.department},
            ${jobUrl("visibility")},
            ${jobUrl("visibility")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.outside.id},
            ${jobFixtures.outside.slug},
            ${jobFixtures.outside.positionName},
            ${outsideSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.outside.department},
            ${jobUrl("outside")},
            ${jobUrl("outside")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.acceptance.id},
            ${jobFixtures.acceptance.slug},
            ${jobFixtures.acceptance.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.acceptance.department},
            ${jobUrl("acceptance")},
            ${jobUrl("acceptance")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.conflict.id},
            ${jobFixtures.conflict.slug},
            ${jobFixtures.conflict.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.conflict.department},
            ${jobUrl("conflict")},
            ${jobUrl("conflict")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.decline.id},
            ${jobFixtures.decline.slug},
            ${jobFixtures.decline.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.decline.department},
            ${jobUrl("decline")},
            ${jobUrl("decline")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.archive.id},
            ${jobFixtures.archive.slug},
            ${jobFixtures.archive.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.archive.department},
            ${jobUrl("archive")},
            ${jobUrl("archive")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.concurrentReview.id},
            ${jobFixtures.concurrentReview.slug},
            ${jobFixtures.concurrentReview.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.concurrentReview.department},
            ${jobUrl("concurrent-review")},
            ${jobUrl("concurrent-review")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.rollback.id},
            ${jobFixtures.rollback.slug},
            ${jobFixtures.rollback.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.rollback.department},
            ${jobUrl("rollback")},
            ${jobUrl("rollback")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          ),
          (
            ${jobFixtures.rollbackBlocker.id},
            ${jobFixtures.rollbackBlocker.slug},
            ${jobFixtures.rollbackBlocker.positionName},
            ${grantedSeasonId},
            'Synthetic Evidence University',
            ${jobFixtures.rollbackBlocker.department},
            ${jobUrl("rollback-blocker")},
            ${jobUrl("rollback-blocker")},
            array['Assistant Professor'],
            'tenure_track',
            'North America',
            'published'
          )
      `;
      await transaction`
        insert into jobs (
          id,
          slug,
          position_name,
          season_id,
          university_id,
          university,
          school_department,
          url,
          canonical_url,
          job_types,
          tenure_track,
          region,
          status
        )
        values (
          ${jobFixtures.catalogDrift.id},
          ${jobFixtures.catalogDrift.slug},
          ${jobFixtures.catalogDrift.positionName},
          ${grantedSeasonId},
          ${catalogSourceUniversityId},
          ${catalogSourceUniversityName},
          ${jobFixtures.catalogDrift.department},
          ${jobUrl("catalog-drift")},
          ${jobUrl("catalog-drift")},
          array['Assistant Professor'],
          'tenure_track',
          'North America',
          'published'
        )
      `;
    });

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const suggestionToken = await insertApiToken({
      userId: agentUserId,
      name: "Synthetic suggestion agent",
      tokenHash: digest(`${runId}:suggestion-token`),
      tokenPrefix: "isj_suggest_test",
      scopes: ["jobs:suggest"],
      expiresAt,
    });
    const quotaToken = await insertApiToken({
      userId: agentUserId,
      name: "Synthetic quota agent",
      tokenHash: digest(`${runId}:quota-token`),
      tokenPrefix: "isj_quota_test",
      scopes: ["jobs:suggest"],
      expiresAt,
    });
    suggestionPrincipal = {
      user: agentUser,
      scopes: ["jobs:suggest"],
      tokenId: suggestionToken.id,
      tokenKind: "personal",
      oauthClientId: null,
    };
    quotaPrincipal = {
      user: agentUser,
      scopes: ["jobs:suggest"],
      tokenId: quotaToken.id,
      tokenKind: "personal",
      oauthClientId: null,
    };
  });

  afterAll(async () => {
    if (!sql) return;
    await sql.begin(async (transaction) => {
      await transaction`
        delete from audit_log
        where actor_id in (${agentUserId}, ${moderatorUserId})
          or entity_id in (
            ${idempotencyJobId},
            ${quotaJobId},
            ${visibilityJobId},
            ${outsideJobId},
            ${acceptanceJobId},
            ${conflictJobId},
            ${declineJobId},
            ${archiveJobId},
            ${concurrentReviewJobId},
            ${rollbackJobId},
            ${rollbackBlockerJobId},
            ${catalogDriftJobId}
          )
      `;
      await transaction`
        delete from jobs
        where id in (
          ${idempotencyJobId},
          ${quotaJobId},
          ${visibilityJobId},
          ${outsideJobId},
          ${acceptanceJobId},
          ${conflictJobId},
          ${declineJobId},
          ${archiveJobId},
          ${concurrentReviewJobId},
          ${rollbackJobId},
          ${rollbackBlockerJobId},
          ${catalogDriftJobId}
        )
      `;
      await transaction`
        delete from universities
        where id in (
          ${catalogSourceUniversityId},
          ${catalogTargetUniversityId}
        )
      `;
      await transaction`
        delete from users
        where id in (${agentUserId}, ${moderatorUserId})
      `;
      await transaction`
        delete from seasons
        where id in (${grantedSeasonId}, ${outsideSeasonId})
      `;
    });
  });

  it("persists least-privilege token provenance and makes external IDs idempotent", async () => {
    const input = suggestionInput(
      { positionName: "Synthetic corrected idempotency role" },
      "idempotency",
      `external-${runId}-idempotency`,
    );

    const first = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.idempotency.slug,
      input,
    );
    const retry = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.idempotency.slug,
      input,
    );

    expect(retry).toEqual(first);
    expect(first).toMatchObject({
      jobSlug: jobFixtures.idempotency.slug,
      status: "pending",
    });

    const [stored] = await sql`
      select
        suggestions.source_kind,
        suggestions.source_label,
        suggestions.submitted_by_user_id,
        suggestions.submitted_by_token_id,
        suggestions.external_id,
        suggestions.proposed_changes,
        tokens.scopes
      from job_edit_suggestions as suggestions
      join api_tokens as tokens
        on tokens.id = suggestions.submitted_by_token_id
      where suggestions.id = ${first.id}
    `;
    expect(stored).toMatchObject({
      source_kind: "personal_token",
      source_label: "Synthetic suggestion agent",
      submitted_by_user_id: agentUserId,
      submitted_by_token_id: suggestionPrincipal.tokenId,
      external_id: `external-${runId}-idempotency`,
      proposed_changes: {
        positionName: "Synthetic corrected idempotency role",
      },
      scopes: ["jobs:suggest"],
    });

    await expect(
      submitJobEditSuggestion(
        suggestionPrincipal,
        jobFixtures.idempotency.slug,
        {
          ...input,
          changes: { positionName: "A different idempotent proposal" },
        },
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "idempotency_conflict",
    });
    await expect(
      submitJobEditSuggestion(
        suggestionPrincipal,
        jobFixtures.idempotency.slug,
        suggestionInput(
          { positionName: "Synthetic corrected idempotency role" },
          "duplicate",
          `external-${runId}-duplicate`,
        ),
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "duplicate_suggestion",
    });
  });

  it("enforces the per-job pending quota for each credential", async () => {
    for (let index = 1; index <= 3; index += 1) {
      await expect(
        submitJobEditSuggestion(
          quotaPrincipal,
          jobFixtures.quota.slug,
          suggestionInput(
            { positionName: `Synthetic quota proposal ${index}` },
            `quota-${index}`,
            `external-${runId}-quota-${index}`,
          ),
        ),
      ).resolves.toMatchObject({ status: "pending" });
    }

    await expect(
      submitJobEditSuggestion(
        quotaPrincipal,
        jobFixtures.quota.slug,
        suggestionInput(
          { positionName: "Synthetic quota proposal four" },
          "quota-4",
          `external-${runId}-quota-4`,
        ),
      ),
    ).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
    });

    const [stored] = await sql`
      select count(*)::integer as pending_count
      from job_edit_suggestions
      where submitted_by_token_id = ${quotaPrincipal.tokenId}
        and job_id = ${quotaJobId}
        and status = 'pending'
    `;
    expect(stored.pending_count).toBe(3);
  });

  it("limits suggestion visibility and review authority to granted seasons", async () => {
    const destinationSuggestion = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.visibility.slug,
      suggestionInput(
        { seasonSlug: outsideSeasonSlug },
        "unauthorized-destination",
        `external-${runId}-unauthorized-destination`,
      ),
    );
    const outsideSuggestion = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.outside.slug,
      suggestionInput(
        { positionName: "Synthetic outside corrected role" },
        "outside",
        `external-${runId}-outside`,
      ),
    );

    const visible = await listPendingJobEditSuggestionsForModerator(
      seasonModerator,
      visibilityJobId,
    );
    const hidden = await listPendingJobEditSuggestionsForModerator(
      seasonModerator,
      outsideJobId,
    );
    expect(visible).toEqual([
      expect.objectContaining({
        id: destinationSuggestion.id,
        fields: [
          expect.objectContaining({
            field: "seasonSlug",
            state: "invalid",
          }),
        ],
      }),
    ]);
    expect(hidden).toEqual([]);

    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: outsideSuggestion.id,
        decision: "accept",
        fields: ["positionName"],
      }),
    ).rejects.toMatchObject({ status: 403, code: "forbidden" });
    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: destinationSuggestion.id,
        decision: "accept",
        fields: ["seasonSlug"],
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: "destination_forbidden",
    });

    const unresolved = await sql`
      select id, status
      from job_edit_suggestions
      where id in (${outsideSuggestion.id}, ${destinationSuggestion.id})
      order by id
    `;
    expect(unresolved).toHaveLength(2);
    expect(unresolved.every((row) => row.status === "pending")).toBe(true);
  });

  it("partially accepts safe fields and records job history plus private audit atomically", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.acceptance.slug,
      suggestionInput(
        {
          positionName: "Synthetic accepted role",
          schoolDepartment: "Proposed synthetic department",
        },
        "partial-acceptance",
        `external-${runId}-partial-acceptance`,
      ),
    );

    const result = await reviewJobEditSuggestion(seasonModerator, {
      suggestionId: receipt.id,
      decision: "accept",
      fields: ["positionName"],
    });
    expect(result).toMatchObject({
      status: "partially_accepted",
      changedJob: true,
      appliedFields: ["positionName"],
      declinedFields: ["schoolDepartment"],
    });

    const [job] = await sql`
      select position_name, school_department
      from jobs
      where id = ${acceptanceJobId}
    `;
    const [suggestion] = await sql`
      select
        status,
        applied_changes,
        declined_fields,
        reviewed_by,
        reviewed_at,
        resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    const [latestHistory] = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${acceptanceJobId}
      order by edited_at desc, id desc
      limit 1
    `;
    const audit = await sql`
      select actor_id, action, entity_type
      from audit_log
      where entity_id = ${receipt.id}
      order by created_at, id
    `;

    expect(job).toMatchObject({
      position_name: "Synthetic accepted role",
      school_department: jobFixtures.acceptance.department,
    });
    expect(suggestion).toMatchObject({
      status: "partially_accepted",
      applied_changes: { positionName: "Synthetic accepted role" },
      declined_fields: ["schoolDepartment"],
      reviewed_by: moderatorUserId,
    });
    expect(suggestion.reviewed_at).toBeTruthy();
    expect(suggestion.resolved_at).toBeTruthy();
    expect(latestHistory).toEqual({
      edit_kind: "updated",
      changes: [
        {
          field: "positionName",
          previousValue: jobFixtures.acceptance.positionName,
          newValue: "Synthetic accepted role",
        },
      ],
    });
    expect(audit).toEqual([
      {
        actor_id: agentUserId,
        action: "job.suggestion_submitted",
        entity_type: "job_edit_suggestion",
      },
      {
        actor_id: moderatorUserId,
        action: "job.suggestion_partially_accepted",
        entity_type: "job_edit_suggestion",
      },
    ]);
  });

  it("keeps a stale conflicting suggestion pending without overwriting the job", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.conflict.slug,
      suggestionInput(
        { positionName: "Synthetic proposed conflict role" },
        "conflict",
        `external-${runId}-conflict`,
      ),
    );
    await sql`
      update jobs
      set
        position_name = 'Synthetic independent moderator edit',
        updated_at = statement_timestamp()
      where id = ${conflictJobId}
    `;

    const reviewable = await listPendingJobEditSuggestionsForModerator(
      seasonModerator,
      conflictJobId,
    );
    expect(reviewable).toEqual([
      expect.objectContaining({
        id: receipt.id,
        fields: [
          expect.objectContaining({
            field: "positionName",
            state: "conflict",
          }),
        ],
      }),
    ]);
    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["positionName"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "suggestion_conflict",
    });

    const [job] = await sql`
      select position_name
      from jobs
      where id = ${conflictJobId}
    `;
    const [suggestion] = await sql`
      select status, reviewed_at, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(job.position_name).toBe("Synthetic independent moderator edit");
    expect(suggestion).toEqual({
      status: "pending",
      reviewed_at: null,
      resolved_at: null,
    });
  });

  it("declines without changing the job or adding public edit history", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.decline.slug,
      suggestionInput(
        { positionName: "Synthetic declined role" },
        "decline",
        `external-${runId}-decline`,
      ),
    );
    const [before] = await sql`
      select count(*)::integer as history_count
      from job_edit_history
      where job_id = ${declineJobId}
    `;

    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "decline",
        reason: "outdated",
        note: "A newer synthetic source supersedes this evidence.",
      }),
    ).resolves.toMatchObject({
      status: "declined",
      changedJob: false,
      declinedFields: ["positionName"],
    });

    const [job] = await sql`
      select position_name
      from jobs
      where id = ${declineJobId}
    `;
    const [suggestion] = await sql`
      select
        status,
        review_reason,
        review_note,
        reviewed_by,
        applied_changes
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    const [after] = await sql`
      select count(*)::integer as history_count
      from job_edit_history
      where job_id = ${declineJobId}
    `;
    expect(job.position_name).toBe(jobFixtures.decline.positionName);
    expect(suggestion).toMatchObject({
      status: "declined",
      review_reason: "outdated",
      review_note: "A newer synthetic source supersedes this evidence.",
      reviewed_by: moderatorUserId,
      applied_changes: {},
    });
    expect(after.history_count).toBe(before.history_count);
  });

  it("supersedes pending suggestions when their published job is archived", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.archive.slug,
      suggestionInput(
        { schoolDepartment: "Synthetic archived department" },
        "archive",
        `external-${runId}-archive`,
      ),
    );

    await expect(
      moderateJob({
        action: "archive",
        actor: seasonModerator,
        jobId: archiveJobId,
      }),
    ).resolves.toMatchObject({
      slug: jobFixtures.archive.slug,
      seasonSlug: grantedSeasonSlug,
    });

    const [job] = await sql`
      select status
      from jobs
      where id = ${archiveJobId}
    `;
    const [suggestion] = await sql`
      select status, resolved_at, applied_changes, reviewed_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    const [audit] = await sql`
      select actor_id, action, metadata
      from audit_log
      where entity_id = ${receipt.id}
        and action = 'job.suggestion_superseded'
    `;
    expect(job.status).toBe("archived");
    expect(suggestion).toMatchObject({
      status: "superseded",
      applied_changes: {},
      reviewed_at: null,
    });
    expect(suggestion.resolved_at).toBeTruthy();
    expect(audit).toMatchObject({
      actor_id: moderatorUserId,
      action: "job.suggestion_superseded",
      metadata: {
        jobId: archiveJobId,
        reason: "job_archived",
      },
    });
  });

  it("serializes concurrent reviews so exactly one resolution is committed", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.concurrentReview.slug,
      suggestionInput(
        { positionName: "Synthetic concurrently accepted role" },
        "concurrent-review",
        `external-${runId}-concurrent-review`,
      ),
    );

    const outcomes = await Promise.allSettled([
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["positionName"],
      }),
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["positionName"],
      }),
    ]);

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const fulfilled = outcomes.find(
      (outcome) => outcome.status === "fulfilled",
    );
    const rejected = outcomes.find(
      (outcome) => outcome.status === "rejected",
    );
    if (!fulfilled || fulfilled.status !== "fulfilled") {
      throw new Error("Expected one concurrent review to succeed");
    }
    if (!rejected || rejected.status !== "rejected") {
      throw new Error("Expected one concurrent review to fail");
    }
    expect(fulfilled.value).toMatchObject({
      status: "accepted",
      changedJob: true,
      appliedFields: ["positionName"],
    });
    expect(rejected.reason).toMatchObject({
      status: 409,
      code: "suggestion_already_resolved",
    });

    const [job] = await sql`
      select position_name
      from jobs
      where id = ${concurrentReviewJobId}
    `;
    const [suggestion] = await sql`
      select status, reviewed_by, reviewed_at, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    const [history] = await sql`
      select count(*)::integer as update_count
      from job_edit_history
      where job_id = ${concurrentReviewJobId}
        and edit_kind = 'updated'
    `;
    const [audit] = await sql`
      select count(*)::integer as acceptance_count
      from audit_log
      where entity_id = ${receipt.id}
        and action = 'job.suggestion_accepted'
    `;

    expect(job.position_name).toBe("Synthetic concurrently accepted role");
    expect(suggestion).toMatchObject({
      status: "accepted",
      reviewed_by: moderatorUserId,
    });
    expect(suggestion.reviewed_at).toBeTruthy();
    expect(suggestion.resolved_at).toBeTruthy();
    expect(history.update_count).toBe(1);
    expect(audit.acceptance_count).toBe(1);
  });

  it("rolls back suggestion resolution when the job update cannot apply", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.rollback.slug,
      suggestionInput(
        { url: jobUrl("rollback-blocker") },
        "rollback",
        `external-${runId}-rollback`,
      ),
    );
    const [historyBefore] = await sql`
      select count(*)::integer as update_count
      from job_edit_history
      where job_id = ${rollbackJobId}
        and edit_kind = 'updated'
    `;

    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["url"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "duplicate_job",
    });

    const [job] = await sql`
      select url, canonical_url
      from jobs
      where id = ${rollbackJobId}
    `;
    const [suggestion] = await sql`
      select status, applied_changes, reviewed_by, reviewed_at, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    const [historyAfter] = await sql`
      select count(*)::integer as update_count
      from job_edit_history
      where job_id = ${rollbackJobId}
        and edit_kind = 'updated'
    `;
    const [resolutionAudit] = await sql`
      select count(*)::integer as resolution_count
      from audit_log
      where entity_id = ${receipt.id}
        and action in (
          'job.suggestion_accepted',
          'job.suggestion_partially_accepted'
        )
    `;

    expect(job).toEqual({
      url: jobUrl("rollback"),
      canonical_url: jobUrl("rollback"),
    });
    expect(suggestion).toEqual({
      status: "pending",
      applied_changes: {},
      reviewed_by: null,
      reviewed_at: null,
      resolved_at: null,
    });
    expect(historyAfter.update_count).toBe(historyBefore.update_count);
    expect(resolutionAudit.resolution_count).toBe(0);
  });

  it("keeps catalog-drifted relationship proposals pending as conflicts", async () => {
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.catalogDrift.slug,
      suggestionInput(
        {
          university: catalogTargetUniversityName,
          region: "Europe",
        },
        "catalog-drift",
        `external-${runId}-catalog-drift`,
      ),
    );
    const [storedBeforeDrift] = await sql`
      select proposed_university_id
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(storedBeforeDrift.proposed_university_id).toBe(
      catalogTargetUniversityId,
    );

    await sql`
      update universities
      set
        name = ${`${catalogTargetUniversityName} Renamed`},
        updated_at = statement_timestamp()
      where id = ${catalogTargetUniversityId}
    `;

    const reviewable = await listPendingJobEditSuggestionsForModerator(
      seasonModerator,
      catalogDriftJobId,
    );
    expect(reviewable).toHaveLength(1);
    const relationshipFields = reviewable[0]?.fields.filter(
      (field) => field.dependencyGroup === "university",
    );
    expect(relationshipFields).toHaveLength(2);
    expect(
      relationshipFields?.every((field) => field.state === "invalid"),
    ).toBe(true);

    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["university", "region"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "suggestion_conflict",
    });

    const [job] = await sql`
      select university_id, university, region
      from jobs
      where id = ${catalogDriftJobId}
    `;
    const [suggestion] = await sql`
      select status, applied_changes, reviewed_at, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(job).toEqual({
      university_id: catalogSourceUniversityId,
      university: catalogSourceUniversityName,
      region: "North America",
    });
    expect(suggestion).toEqual({
      status: "pending",
      applied_changes: {},
      reviewed_at: null,
      resolved_at: null,
    });
  });

  it("blocks a canonical region change that was a no-op and omitted from the visible proposal", async () => {
    await sql`
      update universities
      set
        name = ${catalogTargetUniversityName},
        region = 'North America',
        updated_at = statement_timestamp()
      where id = ${catalogTargetUniversityId}
    `;
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.catalogDrift.slug,
      suggestionInput(
        { university: catalogTargetUniversityName },
        "hidden-catalog-region-drift",
        `external-${runId}-hidden-catalog-region-drift`,
      ),
    );
    const [stored] = await sql`
      select proposed_changes, base_values, proposed_university_id
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(stored).toMatchObject({
      proposed_changes: { university: catalogTargetUniversityName },
      base_values: {
        university: catalogSourceUniversityName,
        region: "North America",
      },
      proposed_university_id: catalogTargetUniversityId,
    });

    await sql`
      update universities
      set
        region = 'Europe',
        updated_at = statement_timestamp()
      where id = ${catalogTargetUniversityId}
    `;

    const reviewable = await listPendingJobEditSuggestionsForModerator(
      seasonModerator,
      catalogDriftJobId,
    );
    const hiddenDriftSuggestion = reviewable.find(
      (suggestion) => suggestion.id === receipt.id,
    );
    expect(hiddenDriftSuggestion?.fields).toEqual([
      expect.objectContaining({
        field: "university",
        state: "invalid",
      }),
    ]);
    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["university"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "suggestion_conflict",
    });

    const [job] = await sql`
      select university_id, university, region
      from jobs
      where id = ${catalogDriftJobId}
    `;
    const [suggestion] = await sql`
      select status, applied_changes, reviewed_at, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(job).toEqual({
      university_id: catalogSourceUniversityId,
      university: catalogSourceUniversityName,
      region: "North America",
    });
    expect(suggestion).toEqual({
      status: "pending",
      applied_changes: {},
      reviewed_at: null,
      resolved_at: null,
    });
  });

  it("accepts a raw university proposal by unlinking the current directory relationship", async () => {
    const rawUniversity = `Independent Synthetic Institute ${runToken.slice(0, 8)}`;
    const receipt = await submitJobEditSuggestion(
      suggestionPrincipal,
      jobFixtures.catalogDrift.slug,
      suggestionInput(
        { university: rawUniversity },
        "raw-university",
        `external-${runId}-raw-university`,
      ),
    );
    const [stored] = await sql`
      select
        base_university_id,
        proposed_university_id,
        proposed_changes
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(stored).toMatchObject({
      base_university_id: catalogSourceUniversityId,
      proposed_university_id: null,
      proposed_changes: { university: rawUniversity },
    });

    await expect(
      reviewJobEditSuggestion(seasonModerator, {
        suggestionId: receipt.id,
        decision: "accept",
        fields: ["university"],
      }),
    ).resolves.toMatchObject({
      status: "accepted",
      changedJob: true,
      appliedFields: ["university"],
    });

    const [job] = await sql`
      select university_id, university, region
      from jobs
      where id = ${catalogDriftJobId}
    `;
    const [suggestion] = await sql`
      select status, applied_changes, reviewed_by, resolved_at
      from job_edit_suggestions
      where id = ${receipt.id}
    `;
    expect(job).toEqual({
      university_id: null,
      university: rawUniversity,
      region: "North America",
    });
    expect(suggestion).toMatchObject({
      status: "accepted",
      applied_changes: { university: rawUniversity },
      reviewed_by: moderatorUserId,
    });
    expect(suggestion.resolved_at).toBeTruthy();
  });
});

function suggestionInput(
  changes: JobSuggestionChanges,
  evidenceSuffix: string,
  externalId: string,
) {
  return {
    changes,
    rationale: `Synthetic rationale for ${evidenceSuffix}.`,
    evidence: [
      {
        url: `https://evidence.example.test/${runId}/${evidenceSuffix}`,
        title: `Synthetic evidence ${evidenceSuffix}`,
        quote: "Synthetic evidence excerpt.",
      },
    ],
    confidence: 0.875,
    externalId,
  };
}

function jobUrl(suffix: string): string {
  return `https://jobs.example.test/${runId}/${suffix}`;
}

function assertDisposableTestDatabase(): void {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL is required for database integration tests");
  }
  const url = new URL(rawUrl);
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  const loopback = new Set(["127.0.0.1", "::1", "localhost"]);
  if (!loopback.has(url.hostname) || !databaseName.endsWith("_test")) {
    throw new Error(
      "Database integration tests require a loopback database ending in _test",
    );
  }
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

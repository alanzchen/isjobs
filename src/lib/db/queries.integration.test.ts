import { createHash, randomUUID } from "node:crypto";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closeNodeDatabasePools } from "@/lib/db/client";

import {
  consumeWebAuthnChallenge,
  createSession,
  deleteApplicationForUser,
  ensureApplicationForPublicJob,
  exchangeOAuthAuthorizationCode,
  findApiTokenByHash,
  findPasskeyCredential,
  findPasswordCredentialByUsername,
  findPasswordCredentialForUser,
  findUserBySessionTokenHash,
  getAccountCredentialSummary,
  getPublishedJobBySlug,
  getUniversityProfileBySlug,
  insertApiToken,
  insertPasskeyCredentialForUser,
  insertPasswordCredentialForUser,
  insertApplication,
  insertApplicationEventForUser,
  insertJobSubmission,
  insertOAuthAuthorizationCode,
  insertOAuthClient,
  listApplicationEvents,
  listApplicationsForUser,
  listPasskeyCredentialsForUser,
  listPublishedJobsForSeason,
  listPublishedJobsPageForSeason,
  listUniversitiesPage,
  listUniversityJobsPage,
  moderateJob,
  moveApplicationStatus,
  rotateOAuthRefreshToken,
  revokeApiToken,
  revokeApiTokenByHash,
  revokeOAuthRefreshTokenByHash,
  replacePasswordCredentialForUser,
  revokePasskeyCredentialForUser,
  setUserSuspensionByAdmin,
  storeWebAuthnChallenge,
  unpublishJobByActor,
  updateApplicationForUser,
  updateJobByModerator,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import type { JobSort } from "@/lib/job-sort";
import type { JobSubmissionResult } from "@/lib/workflows";

// Node pools need no mocked Next request scope and close at suite shutdown.
afterAll(closeNodeDatabasePools);

const runIntegration = process.env.RUN_DB_INTEGRATION === "1";
const integrationDescribe = runIntegration ? describe : describe.skip;
const runId = randomUUID();
const firstIntegrationSeasonYear =
  1000 + (Number.parseInt(runId.replaceAll("-", "").slice(0, 4), 16) % 8998);
const matchingSeasonSlug = String(firstIntegrationSeasonYear);
const otherSeasonSlug = String(firstIntegrationSeasonYear + 1);
const matchingSeasonStartsOn = `${matchingSeasonSlug}-06-01`;
const matchingSeasonEndsOn = `${otherSeasonSlug}-05-31`;
const otherSeasonStartsOn = `${otherSeasonSlug}-06-01`;
const otherSeasonEndsOn = `${firstIntegrationSeasonYear + 2}-05-31`;
const historySeasonYear =
  1000 + ((firstIntegrationSeasonYear - 1000 + 4000) % 8998);
const historySeasonSlug = String(historySeasonYear);
const editedHistorySeasonSlug = String(historySeasonYear + 1);
const historySeasonStartsOn = `${historySeasonSlug}-06-01`;
const historySeasonEndsOn = `${historySeasonYear + 1}-05-31`;
const fallbackSeasonYear =
  1000 + ((firstIntegrationSeasonYear - 1000 + 2000) % 8998);
const fallbackSeasonSlug = String(fallbackSeasonYear);
const fallbackSeasonStartsOn = `${fallbackSeasonSlug}-07-01`;
const fallbackSeasonEndsOn = `${fallbackSeasonYear + 1}-05-31`;
const actorId = randomUUID();
const adminId = randomUUID();
const suspendedUserId = randomUUID();
const passkeyOnlyUserId = randomUUID();
const matchingSeasonId = randomUUID();
const otherSeasonId = randomUUID();
const historySeasonId = randomUUID();
const fallbackSeasonId = randomUUID();
const historyUniversityId = randomUUID();
const historyUniversityName = `Integration History University ${runId.slice(0, 8)}`;
const historyUniversitySlug = `integration-history-${runId}`;
const universityClassificationBatchId = randomUUID();
const editedHistoryUniversityName = `Edited ${historyUniversityName}`;
const matchingJobId = randomUUID();
const otherJobId = randomUUID();
const rollbackJobId = randomUUID();
const sortAlphaJobId = randomUUID();
const sortBetaJobId = randomUUID();
const sortNullJobId = randomUUID();
const sortSearchToken = `orderingbeacon${runId.replaceAll("-", "")}`;
const historyJobId = randomUUID();
const historySecondJobId = randomUUID();
const historyUnlinkedJobId = randomUUID();
const fallbackHistoryJobId = randomUUID();
const privateDraftJobId = randomUUID();
const ownedUnpublishJobId = randomUUID();
const grantedUnpublishJobId = randomUUID();
const moderatedUnpublishJobId = randomUUID();
const applicationId = randomUUID();
const oauthClientId = `isj_client_integration_${runId.replaceAll("-", "")}`;
const suspensionOauthClientId = `isj_client_suspend_${runId.replaceAll("-", "")}`;

function asIsoTimestamp(value: unknown): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(String(value)).toISOString();
}

const publicJobSortCases: Array<{
  name: string;
  sort: JobSort;
  expectedIds: string[];
}> = [
  {
    name: "deadline ascending",
    sort: { key: "deadline", direction: "asc" },
    expectedIds: [sortAlphaJobId, sortBetaJobId, sortNullJobId],
  },
  {
    name: "deadline descending",
    sort: { key: "deadline", direction: "desc" },
    expectedIds: [sortBetaJobId, sortAlphaJobId, sortNullJobId],
  },
  {
    name: "job posted ascending",
    sort: { key: "posted", direction: "asc" },
    expectedIds: [sortBetaJobId, sortAlphaJobId, sortNullJobId],
  },
  {
    name: "job posted descending",
    sort: { key: "posted", direction: "desc" },
    expectedIds: [sortAlphaJobId, sortBetaJobId, sortNullJobId],
  },
  {
    name: "added ascending",
    sort: { key: "added", direction: "asc" },
    expectedIds: [sortBetaJobId, sortAlphaJobId, sortNullJobId],
  },
  {
    name: "added descending",
    sort: { key: "added", direction: "desc" },
    expectedIds: [sortNullJobId, sortAlphaJobId, sortBetaJobId],
  },
];

const actor: PublicUser = {
  id: actorId,
  name: "Integration Moderator",
  role: "member",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const admin: PublicUser = {
  id: adminId,
  name: "Integration Administrator",
  role: "admin",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

integrationDescribe("database authorization and transaction integration", () => {
  let sql: postgres.Sql;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
    await sql.begin(async (transaction) => {
      await transaction`
        insert into users (id, name, role)
        values
          (${actorId}, ${actor.name}, 'member'),
          (${adminId}, ${admin.name}, 'admin'),
          (${suspendedUserId}, 'Integration Account', 'member'),
          (${passkeyOnlyUserId}, 'Passkey-only Integration Account', 'member')
      `;
      await transaction`
        insert into seasons (id, slug, name, starts_on, ends_on)
        values
          (${matchingSeasonId}, ${matchingSeasonSlug}, 'Integration A', ${matchingSeasonStartsOn}, ${matchingSeasonEndsOn}),
          (${otherSeasonId}, ${otherSeasonSlug}, 'Integration B', ${otherSeasonStartsOn}, ${otherSeasonEndsOn}),
          (${historySeasonId}, ${historySeasonSlug}, 'Integration History', ${historySeasonStartsOn}, ${historySeasonEndsOn}),
          (${fallbackSeasonId}, ${fallbackSeasonSlug}, 'Integration Fallback', ${fallbackSeasonStartsOn}, ${fallbackSeasonEndsOn})
      `;
      await transaction`
        insert into universities (id, name, slug, city, country, region)
        values (
          ${historyUniversityId},
          ${historyUniversityName},
          ${historyUniversitySlug},
          'Unknown',
          'Unknown',
          'North America'
        )
      `;
      await transaction`
        insert into university_aliases (university_id, alias)
        values (${historyUniversityId}, ${`Integration Alias ${runId.slice(0, 8)}`})
      `;
      await transaction`
        insert into import_batches (id, source_name, source_file, metadata)
        values (
          ${universityClassificationBatchId},
          'carnegie_classifications',
          ${`integration-carnegie-${runId}.xlsx`},
          ${JSON.stringify({
            sourceUrl: "https://carnegie.example/integration-data",
            publishedOn: "2025-10-10",
            retrievedOn: "2026-08-29",
            license: "CC BY-NC-SA 4.0",
          })}::jsonb
        )
      `;
      await transaction`
        insert into university_classifications (
          university_id,
          classification_scheme,
          edition_year,
          classification_code,
          classification_label,
          import_batch_id
        )
        values
          (
            ${historyUniversityId},
            'carnegie_research',
            2021,
            'R2',
            'Research 2: High Spending and Doctorate Production',
            ${universityClassificationBatchId}
          ),
          (
            ${historyUniversityId},
            'carnegie_research',
            2025,
            'R1',
            'Research 1: Very High Spending and Doctorate Production',
            ${universityClassificationBatchId}
          ),
          (
            ${historyUniversityId},
            'carnegie_institutional',
            2025,
            '21',
            'Mixed Undergraduate/Graduate-Doctorate Large',
            ${universityClassificationBatchId}
          )
      `;
      await transaction`
        insert into season_moderators (season_id, user_id)
        values (${matchingSeasonId}, ${actorId})
      `;
      await transaction`
        insert into jobs (
          id, slug, position_name, season_id, university_id, university, school_department,
          url, canonical_url, job_types, tenure_track, region, status
        )
        values
          (
            ${matchingJobId}, ${`integration-${runId}-matching`}, 'Matching job', ${matchingSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/matching`},
            ${`https://example.test/${runId}/matching`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${otherJobId}, ${`integration-${runId}-other`}, 'Other job', ${otherSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/other`},
            ${`https://example.test/${runId}/other`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${rollbackJobId}, ${`integration-${runId}-rollback`}, 'Rollback job', ${matchingSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/rollback`},
            ${`https://example.test/${runId}/rollback`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${historyJobId}, ${`integration-${runId}-history`}, 'History job', ${historySeasonId},
            ${historyUniversityId}, ${historyUniversityName}, '', ${`https://example.test/${runId}/history`},
            ${`https://example.test/${runId}/history`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          ),
          (
            ${historySecondJobId}, ${`integration-${runId}-history-second`}, 'Second history job', ${otherSeasonId},
            ${historyUniversityId}, ${historyUniversityName}, '', ${`https://example.test/${runId}/history-second`},
            ${`https://example.test/${runId}/history-second`}, array['Teaching Faculty'],
            'non_tenure_track', 'North America', 'published'
          ),
          (
            ${historyUnlinkedJobId}, ${`integration-${runId}-history-unlinked`}, 'Unlinked same-name job', ${matchingSeasonId},
            null, ${historyUniversityName}, '', ${`https://example.test/${runId}/history-unlinked`},
            ${`https://example.test/${runId}/history-unlinked`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          ),
          (
            ${fallbackHistoryJobId}, ${`integration-${runId}-fallback-history`}, 'Fallback history job', ${otherSeasonId}, null,
            'Fallback Integration University', '', ${`https://example.test/${runId}/fallback-history`},
            ${`https://example.test/${runId}/fallback-history`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          ),
          (
            ${privateDraftJobId}, ${`integration-${runId}-private-draft`}, 'Private draft job', ${otherSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/private-draft`},
            ${`https://example.test/${runId}/private-draft`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'pending'
          ),
          (
            ${ownedUnpublishJobId}, ${`integration-${runId}-owned-unpublish`}, 'Owned unpublish job', ${otherSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/owned-unpublish`},
            ${`https://example.test/${runId}/owned-unpublish`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          ),
          (
            ${grantedUnpublishJobId}, ${`integration-${runId}-granted-unpublish`}, 'Granted unpublish job', ${matchingSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/granted-unpublish`},
            ${`https://example.test/${runId}/granted-unpublish`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          ),
          (
            ${moderatedUnpublishJobId}, ${`integration-${runId}-moderated-unpublish`}, 'Moderated unpublish job', ${otherSeasonId}, null,
            'Integration University', '', ${`https://example.test/${runId}/moderated-unpublish`},
            ${`https://example.test/${runId}/moderated-unpublish`}, array['Assistant Professor'],
            'tenure_track', 'North America', 'published'
          )
      `;
      await transaction`
        update jobs
        set submitted_by = case
          when id = ${ownedUnpublishJobId} then ${actorId}::uuid
          when id = ${moderatedUnpublishJobId} then ${adminId}::uuid
          else submitted_by
        end
        where id in (${ownedUnpublishJobId}, ${moderatedUnpublishJobId})
      `;
      await transaction`
        insert into jobs (
          id, slug, position_name, season_id, university, school_department,
          url, canonical_url, job_types, tenure_track, deadline, posted_on,
          region, status, created_at
        )
        values
          (
            ${sortAlphaJobId}, ${`integration-${runId}-sort-alpha`},
            ${`${sortSearchToken} alpha appointment`}, ${matchingSeasonId},
            'Synthetic Ordering University', 'Synthetic Information Systems',
            ${`https://example.test/${runId}/sort-alpha`},
            ${`https://example.test/${runId}/sort-alpha`}, array['Assistant Professor'],
            'tenure_track', '2001-01-10', '2001-02-20', 'North America', 'published',
            '2001-03-02T12:00:00.000Z'
          ),
          (
            ${sortBetaJobId}, ${`integration-${runId}-sort-beta`},
            ${`${sortSearchToken} beta appointment`}, ${matchingSeasonId},
            'Synthetic Ordering University', 'Synthetic Information Systems',
            ${`https://example.test/${runId}/sort-beta`},
            ${`https://example.test/${runId}/sort-beta`}, array['Assistant Professor'],
            'tenure_track', '2001-01-20', '2001-02-10', 'North America', 'published',
            '2001-03-01T12:00:00.000Z'
          ),
          (
            ${sortNullJobId}, ${`integration-${runId}-sort-null`},
            ${`${sortSearchToken} undated appointment`}, ${matchingSeasonId},
            'Synthetic Ordering University', 'Synthetic Information Systems',
            ${`https://example.test/${runId}/sort-null`},
            ${`https://example.test/${runId}/sort-null`}, array['Assistant Professor'],
            'tenure_track', null, null, 'North America', 'published',
            '2001-03-03T12:00:00.000Z'
          )
      `;
      await transaction`
        insert into applications (
          id, user_id, season_id, external_title, external_organization, status, priority
        )
        values (${applicationId}, ${actorId}, ${matchingSeasonId}, 'Integration application', 'Integration University', 'saved', 'medium')
      `;
    });
  });

  afterAll(async () => {
    if (!sql) {
      return;
    }
    await sql.begin(async (transaction) => {
      await transaction`
        delete from audit_log
        where actor_id in (${actorId}, ${adminId}, ${suspendedUserId})
          or entity_id = ${suspendedUserId}
      `;
      await transaction`delete from application_events where user_id = ${actorId}`;
      await transaction`delete from applications where user_id = ${actorId}`;
      await transaction`
        delete from oauth_clients
        where client_id in (${oauthClientId}, ${suspensionOauthClientId})
      `;
      await transaction`
        delete from jobs
        where id in (
          ${matchingJobId},
          ${otherJobId},
          ${rollbackJobId},
          ${sortAlphaJobId},
          ${sortBetaJobId},
          ${sortNullJobId},
          ${historyJobId},
          ${historySecondJobId},
          ${historyUnlinkedJobId},
          ${fallbackHistoryJobId},
          ${privateDraftJobId},
          ${ownedUnpublishJobId},
          ${grantedUnpublishJobId},
          ${moderatedUnpublishJobId}
        )
          or slug in (
            ${`integration-${runId}-submission-a`},
            ${`integration-${runId}-submission-b`},
            ${`integration-${runId}-posted-date`}
          )
      `;
      await transaction`delete from universities where id = ${historyUniversityId}`;
      await transaction`delete from import_batches where id = ${universityClassificationBatchId}`;
      await transaction`
        delete from seasons
        where id in (${matchingSeasonId}, ${otherSeasonId}, ${historySeasonId}, ${fallbackSeasonId})
      `;
      await transaction`
        delete from users
        where id in (${actorId}, ${adminId}, ${suspendedUserId}, ${passkeyOnlyUserId})
      `;
    });
    await sql.end({ timeout: 1 });
  });

  it("rejects a noncanonical season slug at the database boundary", async () => {
    await expect(sql`
      insert into seasons (slug, name, starts_on, ends_on)
      values ('2026-27', 'Invalid integration season', '2026-06-01', '2027-05-31')
    `).rejects.toThrow("seasons_slug_format_check");
  });

  it("defaults and validates saved-filter Carnegie research selections", async () => {
    const legacyStyleFilterId = randomUUID();
    const invalidFilterId = randomUUID();
    const [legacyStyleFilter] = await sql`
      insert into saved_job_filters (
        id,
        user_id,
        name,
        query,
        job_types,
        regions,
        tenure_tracks
      )
      values (
        ${legacyStyleFilterId},
        ${actorId},
        'Synthetic legacy-style filter',
        '',
        array[]::text[],
        array[]::text[],
        array[]::text[]
      )
      returning research_classifications
    `;

    expect(legacyStyleFilter.research_classifications).toEqual([]);
    await expect(sql`
      insert into saved_job_filters (
        id,
        user_id,
        name,
        research_classifications
      )
      values (
        ${invalidFilterId},
        ${actorId},
        'Synthetic invalid research filter',
        array['not-a-carnegie-designation']
      )
    `).rejects.toThrow("saved_job_filters_research_classifications_check");
  });

  it("reads a classified university and its published exact-link history across seasons", async () => {
    const directory = await listUniversitiesPage({
      q: `Integration Alias ${runId.slice(0, 8)}`,
      research: "r1",
      page: 1,
    });
    expect(directory).toMatchObject({
      totalCount: 1,
      universities: [{
        slug: historyUniversitySlug,
        publishedJobCount: 2,
        publishedSeasonCount: 2,
        researchClassification: {
          code: "R1",
          label: "Research 1: Very High Spending and Doctorate Production",
          sourceName: "Carnegie Classifications",
        },
        institutionalClassification: {
          code: "21",
        },
      }],
    });

    await expect(getUniversityProfileBySlug(historyUniversitySlug)).resolves.toMatchObject({
      slug: historyUniversitySlug,
      publishedJobCount: 2,
      publishedSeasonCount: 2,
      researchClassification: { code: "R1", editionYear: 2025 },
    });

    const jobsPage = await listUniversityJobsPage(historyUniversitySlug, 1);
    expect(jobsPage?.totalCount).toBe(2);
    const expectedJobOrder = [
      { id: historySecondJobId, startsOn: otherSeasonStartsOn },
      { id: historyJobId, startsOn: historySeasonStartsOn },
    ]
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))
      .map(({ id }) => id);
    expect(jobsPage?.jobs.map((job) => job.id)).toEqual(expectedJobOrder);
    expect(jobsPage?.jobs.map((job) => job.id)).not.toContain(historyUnlinkedJobId);
  });

  it("filters jobs by the latest linked Carnegie research designation", async () => {
    await expect(listPublishedJobsPageForSeason(
      historySeasonSlug,
      { q: "History job", researchClassifications: ["r1"] },
      1,
    )).resolves.toMatchObject({
      totalCount: 1,
      jobs: [{ id: historyJobId }],
    });
    await expect(listPublishedJobsPageForSeason(
      historySeasonSlug,
      { q: "History job", researchClassifications: ["r2"] },
      1,
    )).resolves.toEqual({ totalCount: 0, jobs: [] });
    await expect(listPublishedJobsPageForSeason(
      matchingSeasonSlug,
      { q: "Unlinked same-name job", researchClassifications: ["unavailable"] },
      1,
    )).resolves.toMatchObject({
      totalCount: 1,
      jobs: [{ id: historyUnlinkedJobId }],
    });
    await expect(listPublishedJobsPageForSeason(
      matchingSeasonSlug,
      { q: "Unlinked same-name job", researchClassifications: ["r1"] },
      1,
    )).resolves.toEqual({ totalCount: 0, jobs: [] });
  });

  it("stores and consumes a user-bound WebAuthn management challenge", async () => {
    const rejectedTokenHash = digest(`${runId}:management-challenge:rejected`);
    const tokenHash = digest(`${runId}:management-challenge:accepted`);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const [account] = await sql`
      select auth_generation
      from users
      where id = ${actorId}
    `;

    await expect(storeWebAuthnChallenge({
      tokenHash: rejectedTokenHash,
      challenge: "synthetic-management-challenge-with-generation",
      ceremony: "authentication",
      pendingUserId: actorId,
      pendingName: null,
      pendingAuthGeneration: Number(account.auth_generation),
      returnTo: "/dashboard/settings/sign-in",
      expiresAt,
    })).rejects.toThrow("webauthn_challenges_state_check");

    await storeWebAuthnChallenge({
      tokenHash,
      challenge: "synthetic-management-challenge",
      ceremony: "authentication",
      pendingUserId: actorId,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard/settings/sign-in",
      expiresAt,
    });

    await expect(
      consumeWebAuthnChallenge(tokenHash, "authentication"),
    ).resolves.toMatchObject({
      tokenHash,
      challenge: "synthetic-management-challenge",
      ceremony: "authentication",
      pendingUserId: actorId,
      pendingName: null,
      pendingAuthGeneration: null,
      returnTo: "/dashboard/settings/sign-in",
    });
    await expect(
      consumeWebAuthnChallenge(tokenHash, "authentication"),
    ).resolves.toBeUndefined();
  });

  it("persists an original posting date independently from database creation time", async () => {
    const postedOn = "2001-02-03";
    const created = await insertJobSubmission(
      makeJobSubmission({
        slug: `integration-${runId}-posted-date`,
        url: `https://example.test/${runId}/posted-date`,
        deadlineIsPriority: true,
        postedOn,
      }),
    );

    expect(created.postedOn).toBe(postedOn);
    expect(created.deadlineIsPriority).toBe(true);
    expect(created.createdAt).not.toBe(`${postedOn}T00:00:00.000Z`);

    const [stored] = await sql`
      select posted_on::text as posted_on, deadline_is_priority, created_at
      from jobs
      where id = ${created.id}
    `;
    expect(String(stored.posted_on).slice(0, 10)).toBe(postedOn);
    expect(stored.deadline_is_priority).toBe(true);
    expect(new Date(stored.created_at).toISOString()).toBe(created.createdAt);
  });

  it.each(publicJobSortCases)(
    "orders public season jobs by $name with nullable dates last",
    async ({ sort, expectedIds }) => {
      const jobs = await listPublishedJobsForSeason(matchingSeasonSlug, {
        q: sortSearchToken,
        sort,
      });

      expect(jobs.map((job) => job.id)).toEqual(expectedIds);
    },
  );

  it("limits a season moderator to jobs in the granted season", async () => {
    await expect(
      moderateJob({ action: "approve", actor, jobId: otherJobId }),
    ).rejects.toThrow("Unable to moderate this job");

    const [otherJob] = await sql`select status from jobs where id = ${otherJobId}`;
    expect(otherJob.status).toBe("pending");

    await expect(
      moderateJob({ action: "approve", actor, jobId: matchingJobId }),
    ).resolves.toEqual({
      slug: `integration-${runId}-matching`,
      seasonSlug: matchingSeasonSlug,
    });

    const [matchingJob] = await sql`select status from jobs where id = ${matchingJobId}`;
    const [auditCount] = await sql`
      select count(*)::integer as count
      from audit_log
      where actor_id = ${actorId} and entity_id = ${matchingJobId}
    `;
    expect(matchingJob.status).toBe("published");
    expect(auditCount.count).toBe(1);
  });

  it("unpublishes only for the owner or an authorized moderator", async () => {
    await expect(unpublishJobByActor({
      actor,
      jobId: moderatedUnpublishJobId,
    })).rejects.toThrow("Unable to unpublish this job");

    await expect(unpublishJobByActor({
      actor,
      jobId: ownedUnpublishJobId,
    })).resolves.toEqual({
      slug: `integration-${runId}-owned-unpublish`,
      seasonSlug: otherSeasonSlug,
    });
    await expect(unpublishJobByActor({
      actor,
      jobId: grantedUnpublishJobId,
    })).resolves.toEqual({
      slug: `integration-${runId}-granted-unpublish`,
      seasonSlug: matchingSeasonSlug,
    });
    await expect(unpublishJobByActor({
      actor: admin,
      jobId: moderatedUnpublishJobId,
    })).resolves.toEqual({
      slug: `integration-${runId}-moderated-unpublish`,
      seasonSlug: otherSeasonSlug,
    });

    const rows = await sql`
      select id, status
      from jobs
      where id in (${ownedUnpublishJobId}, ${grantedUnpublishJobId}, ${moderatedUnpublishJobId})
      order by id
    `;
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.status === "archived")).toBe(true);
    const auditRows = await sql`
      select actor_id, action, entity_id, metadata
      from audit_log
      where entity_id in (${ownedUnpublishJobId}, ${grantedUnpublishJobId}, ${moderatedUnpublishJobId})
      order by entity_id
    `;
    expect(auditRows).toHaveLength(3);
    expect(auditRows.every((row) => row.action === "job.archived")).toBe(true);
    expect(auditRows.every((row) => row.metadata.from === "published")).toBe(true);
    expect(auditRows.every((row) => row.metadata.to === "archived")).toBe(true);
  });

  it("enforces seasonal edits while allowing a global administrator to edit any job", async () => {
    await expect(updateJobByModerator({
      actor,
      jobId: matchingJobId,
      input: {
        seasonId: otherSeasonId,
        universityId: "",
        positionName: "Matching job",
        university: "Integration University",
        schoolDepartment: "",
        url: `https://example.test/${runId}/matching`,
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "",
        postedOn: "",
        region: "North America",
      },
    })).rejects.toThrow("You do not have permission to move this job to that season");

    await expect(updateJobByModerator({
      actor: admin,
      jobId: otherJobId,
      input: {
        seasonId: otherSeasonId,
        universityId: "",
        positionName: "Globally edited job",
        university: "Integration University",
        schoolDepartment: "Information Systems",
        url: `https://example.test/${runId}/other`,
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "",
        postedOn: "2001-02-01",
        region: "North America",
      },
    })).resolves.toMatchObject({
      slug: `integration-${runId}-other`,
      previousSeasonSlug: otherSeasonSlug,
      nextSeasonSlug: otherSeasonSlug,
    });

    const [editedJob] = await sql`
      select position_name, school_department, slug, source
      from jobs
      where id = ${otherJobId}
    `;
    expect(editedJob).toMatchObject({
      position_name: "Globally edited job",
      school_department: "Information Systems",
      slug: `integration-${runId}-other`,
      source: "user_submission",
    });
  });

  it("preserves fallback history and records canonical reference transitions", async () => {
    await sql`
      update jobs
      set
        university = 'Edited Fallback Integration University',
        region = 'Europe',
        updated_at = now()
      where id = ${fallbackHistoryJobId}
    `;

    let historyRows = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${fallbackHistoryJobId}
      order by edited_at, id
    `;

    expect(historyRows).toEqual([
      { edit_kind: "published", changes: [] },
      {
        edit_kind: "updated",
        changes: [
          {
            field: "university",
            previousValue: "Fallback Integration University",
            newValue: "Edited Fallback Integration University",
          },
          {
            field: "region",
            previousValue: "North America",
            newValue: "Europe",
          },
        ],
      },
    ]);

    await sql`
      update jobs
      set
        university_id = ${historyUniversityId},
        season_id = ${historySeasonId},
        updated_at = now()
      where id = ${fallbackHistoryJobId}
    `;

    historyRows = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${fallbackHistoryJobId}
      order by edited_at, id
    `;

    expect(historyRows[2]).toEqual({
      edit_kind: "updated",
      changes: [
        {
          field: "university",
          previousValue: "Edited Fallback Integration University",
          newValue: historyUniversityName,
        },
        {
          field: "region",
          previousValue: "Europe",
          newValue: "North America",
        },
        {
          field: "seasonSlug",
          previousValue: otherSeasonSlug,
          newValue: historySeasonSlug,
        },
      ],
    });
  });

  it("records allowlisted public job edits and returns them on singular public reads", async () => {
    await sql`
      update jobs
      set posted_on = '2099-08-15', updated_at = now()
      where id = ${historyJobId}
    `;
    await sql`
      update jobs
      set
        position_name = 'Edited history job',
        deadline = '2099-10-15',
        deadline_is_priority = true,
        university = 'Hidden fallback university edit',
        region = 'Asia',
        source = 'synthetic_integration_edit',
        updated_at = now()
      where id = ${historyJobId}
    `;
    await sql`
      update universities
      set
        name = ${editedHistoryUniversityName},
        region = 'Europe',
        updated_at = now()
      where id = ${historyUniversityId}
    `;
    await sql`
      update seasons
      set
        slug = ${editedHistorySeasonSlug},
        starts_on = ${`${editedHistorySeasonSlug}-06-01`},
        ends_on = ${`${historySeasonYear + 2}-05-31`},
        updated_at = now()
      where id = ${historySeasonId}
    `;

    const detail = await getPublishedJobBySlug(`integration-${runId}-history`);
    const historyRows = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${historyJobId}
      order by edited_at, id
    `;

    expect(historyRows).toHaveLength(5);
    expect(historyRows[0]).toMatchObject({ edit_kind: "published", changes: [] });
    expect(historyRows[1]).toMatchObject({
      edit_kind: "updated",
      changes: [
        {
          field: "postedOn",
          previousValue: null,
          newValue: "2099-08-15",
        },
      ],
    });
    expect(historyRows[2]).toMatchObject({
      edit_kind: "updated",
      changes: [
        {
          field: "positionName",
          previousValue: "History job",
          newValue: "Edited history job",
        },
        {
          field: "deadline",
          previousValue: null,
          newValue: "2099-10-15",
        },
        {
          field: "deadlineIsPriority",
          previousValue: false,
          newValue: true,
        },
      ],
    });
    expect(JSON.stringify(historyRows[2].changes)).not.toContain("synthetic_integration_edit");
    expect(JSON.stringify(historyRows[2].changes)).not.toContain("Hidden fallback university edit");
    expect(historyRows[3]).toMatchObject({
      edit_kind: "updated",
      changes: [
        {
          field: "university",
          previousValue: historyUniversityName,
          newValue: editedHistoryUniversityName,
        },
        {
          field: "region",
          previousValue: "North America",
          newValue: "Europe",
        },
      ],
    });
    expect(historyRows[4]).toMatchObject({
      edit_kind: "updated",
      changes: [
        {
          field: "seasonSlug",
          previousValue: historySeasonSlug,
          newValue: editedHistorySeasonSlug,
        },
      ],
    });
    expect(detail).toMatchObject({
      university: editedHistoryUniversityName,
      region: "Europe",
      seasonSlug: editedHistorySeasonSlug,
    });
    expect(detail?.editHistory).toEqual(
      historyRows.map((row) => expect.objectContaining({
        kind: row.edit_kind,
        changes: row.changes,
      })),
    );
  });

  it("starts public history at publication without exposing draft edits", async () => {
    await sql`
      update jobs
      set
        position_name = 'Edited private draft job',
        school_department = 'Never-public draft department',
        updated_at = now()
      where id = ${privateDraftJobId}
    `;

    const beforePublication = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${privateDraftJobId}
    `;
    expect(beforePublication).toEqual([]);

    await sql`
      update jobs
      set status = 'published', approved_at = now(), updated_at = now()
      where id = ${privateDraftJobId}
    `;

    const historyRows = await sql`
      select edit_kind, changes
      from job_edit_history
      where job_id = ${privateDraftJobId}
      order by edited_at, id
    `;
    const detail = await getPublishedJobBySlug(`integration-${runId}-private-draft`);

    expect(historyRows).toEqual([{ edit_kind: "published", changes: [] }]);
    expect(detail?.editHistory).toHaveLength(1);
    expect(JSON.stringify(detail?.editHistory)).not.toContain("Never-public draft department");
    expect(JSON.stringify(detail?.editHistory)).not.toContain("Private draft job");
  });

  it("serializes concurrent credential additions and revokes existing sessions", async () => {
    const username = `i${runId.replaceAll("-", "").slice(0, 20)}`;
    const credentialId = `integration-${runId}`;
    const sessionHash = digest(`${runId}:credential-addition:session`);
    const futureMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await expect(createSession({
      userId: actorId,
      tokenHash: sessionHash,
      expectedAuthGeneration: 0,
      expiresAt: futureMonth,
    })).resolves.toBe(true);
    const [passwordAddition, passkeyAddition] = await Promise.all([
      insertPasswordCredentialForUser({
        userId: actorId,
        expectedAuthGeneration: 0,
        username,
        passwordHash: "scrypt:v1:synthetic-integration-hash",
      }),
      insertPasskeyCredentialForUser({
        userId: actorId,
        expectedAuthGeneration: 0,
        maximumPasskeys: 8,
        credential: {
          id: credentialId,
          name: "Integration passkey",
          publicKey: new Uint8Array([1, 2, 3, 4]),
          counter: 0,
          transports: ["internal"],
          deviceType: "multiDevice",
          backedUp: true,
        },
      }),
    ]);

    if (passwordAddition === 1) {
      expect(passkeyAddition).toEqual({ status: "account-changed" });
      await expect(insertPasskeyCredentialForUser({
        userId: actorId,
        expectedAuthGeneration: 1,
        maximumPasskeys: 8,
        credential: {
          id: credentialId,
          name: "Integration passkey",
          publicKey: new Uint8Array([1, 2, 3, 4]),
          counter: 0,
          transports: ["internal"],
          deviceType: "multiDevice",
          backedUp: true,
        },
      })).resolves.toEqual({ status: "added", authGeneration: 2 });
    } else {
      expect(passwordAddition).toBeNull();
      expect(passkeyAddition).toEqual({ status: "added", authGeneration: 1 });
      await expect(insertPasswordCredentialForUser({
        userId: actorId,
        expectedAuthGeneration: 1,
        username,
        passwordHash: "scrypt:v1:synthetic-integration-hash",
      })).resolves.toBe(2);
    }

    await expect(insertPasswordCredentialForUser({
      userId: actorId,
      expectedAuthGeneration: 1,
      username: `stale-${username}`,
      passwordHash: "scrypt:v1:must-not-be-inserted",
    })).resolves.toBeNull();

    await expect(getAccountCredentialSummary(actorId)).resolves.toEqual({
      hasPasskey: true,
      passwordUsername: username,
    });
    await expect(findUserBySessionTokenHash(sessionHash)).resolves.toBeUndefined();
    const [revokedSession] = await sql`
      select count(*)::integer as count
      from sessions
      where token_hash = ${sessionHash}
    `;
    expect(revokedSession.count).toBe(0);
  });

  it("caps concurrent passkey additions and serializes revocation", async () => {
    const firstCredentialId = `multi-first-${runId}`;
    const secondCredentialId = `multi-second-${runId}`;
    const thirdCredentialId = `multi-third-${runId}`;
    const firstAddition = await insertPasskeyCredentialForUser({
      userId: passkeyOnlyUserId,
      expectedAuthGeneration: 0,
      maximumPasskeys: 2,
      credential: {
        id: firstCredentialId,
        name: "Work laptop",
        publicKey: new Uint8Array([10, 11, 12]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    });
    expect(firstAddition).toEqual({ status: "added", authGeneration: 1 });

    const additionResults = await Promise.all([
      insertPasskeyCredentialForUser({
        userId: passkeyOnlyUserId,
        expectedAuthGeneration: 1,
        maximumPasskeys: 2,
        credential: {
          id: secondCredentialId,
          name: "Security key",
          publicKey: new Uint8Array([13, 14, 15]),
          counter: 0,
          transports: ["usb"],
          deviceType: "singleDevice",
          backedUp: false,
        },
      }),
      insertPasskeyCredentialForUser({
        userId: passkeyOnlyUserId,
        expectedAuthGeneration: 1,
        maximumPasskeys: 2,
        credential: {
          id: thirdCredentialId,
          name: "Phone",
          publicKey: new Uint8Array([16, 17, 18]),
          counter: 0,
          transports: ["hybrid"],
          deviceType: "multiDevice",
          backedUp: true,
        },
      }),
    ]);
    expect(additionResults.map((result) => result.status).sort()).toEqual([
      "account-changed",
      "added",
    ]);
    expect(additionResults.find((result) => result.status === "added")).toEqual({
      status: "added",
      authGeneration: 2,
    });

    const credentials = await listPasskeyCredentialsForUser(passkeyOnlyUserId);
    expect(credentials).toHaveLength(2);
    expect(credentials).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: firstCredentialId, name: "Work laptop" }),
    ]));
    const results = await Promise.all([
      revokePasskeyCredentialForUser({
        userId: passkeyOnlyUserId,
        credentialId: credentials[0].id,
        expectedAuthGeneration: 2,
      }),
      revokePasskeyCredentialForUser({
        userId: passkeyOnlyUserId,
        credentialId: credentials[1].id,
        expectedAuthGeneration: 2,
      }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "account-changed",
      "revoked",
    ]);
    expect(results.find((result) => result.status === "revoked")).toEqual({
      status: "revoked",
      authGeneration: 3,
    });
    await expect(listPasskeyCredentialsForUser(passkeyOnlyUserId)).resolves.toHaveLength(1);
  });

  it("optimistically replaces a password and revokes existing sessions", async () => {
    const credential = await findPasswordCredentialForUser(actorId);
    expect(credential).toBeDefined();
    const firstSessionHash = digest(`${runId}:password-reset:first`);
    const secondSessionHash = digest(`${runId}:password-reset:second`);
    const staleSessionHash = digest(`${runId}:password-reset:stale`);
    const futureMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await expect(createSession({
      userId: actorId,
      tokenHash: firstSessionHash,
      expectedAuthGeneration: credential!.authGeneration,
      expiresAt: futureMonth,
    })).resolves.toBe(true);
    await expect(createSession({
      userId: actorId,
      tokenHash: secondSessionHash,
      expectedAuthGeneration: credential!.authGeneration,
      expiresAt: futureMonth,
    })).resolves.toBe(true);

    await expect(replacePasswordCredentialForUser({
      userId: actorId,
      expectedAuthGeneration: credential!.authGeneration,
      currentPasswordHash: credential!.passwordHash,
      passwordHash: "scrypt:v1:synthetic-replaced-hash",
    })).resolves.toBe(credential!.authGeneration + 1);
    await expect(findUserBySessionTokenHash(firstSessionHash)).resolves.toBeUndefined();
    await expect(findUserBySessionTokenHash(secondSessionHash)).resolves.toBeUndefined();
    await expect(createSession({
      userId: actorId,
      tokenHash: staleSessionHash,
      expectedAuthGeneration: credential!.authGeneration,
      expiresAt: futureMonth,
    })).resolves.toBe(false);
    const [staleSession] = await sql`
      select count(*)::integer as count
      from sessions
      where token_hash = ${staleSessionHash}
    `;
    expect(staleSession.count).toBe(0);
    await expect(replacePasswordCredentialForUser({
      userId: actorId,
      expectedAuthGeneration: credential!.authGeneration,
      currentPasswordHash: credential!.passwordHash,
      passwordHash: "scrypt:v1:should-not-win",
    })).resolves.toBeNull();
  });

  it("suspends and reactivates an account with transactional, complete access revocation", async () => {
    const username = `s${runId.replaceAll("-", "").slice(0, 20)}`;
    const passkeyId = `suspension-${runId}`;
    const sessionHash = digest(`${runId}:suspension:session`);
    const personalTokenHash = digest(`${runId}:suspension:personal`);
    const codeHash = digest(`${runId}:suspension:code`);
    const accessTokenHash = digest(`${runId}:suspension:access`);
    const refreshTokenHash = digest(`${runId}:suspension:refresh`);
    const challengeHash = digest(`${runId}:suspension:challenge`);
    const familyId = randomUUID();
    const futureHour = new Date(Date.now() + 60 * 60 * 1000);
    const futureMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await expect(insertPasswordCredentialForUser({
      userId: suspendedUserId,
      expectedAuthGeneration: 0,
      username,
      passwordHash: "scrypt:v1:synthetic-suspension-hash",
    })).resolves.toBe(1);
    const passkeyAddition = await insertPasskeyCredentialForUser({
      userId: suspendedUserId,
      expectedAuthGeneration: 1,
      maximumPasskeys: 8,
      credential: {
        id: passkeyId,
        name: "Suspension passkey",
        publicKey: new Uint8Array([5, 6, 7, 8]),
        counter: 0,
        transports: ["internal"],
        deviceType: "multiDevice",
        backedUp: true,
      },
    });
    expect(passkeyAddition).toEqual({ status: "added", authGeneration: 2 });
    if (passkeyAddition.status !== "added") {
      throw new Error("Expected the suspension-test passkey to be added");
    }
    await expect(createSession({
      userId: suspendedUserId,
      tokenHash: sessionHash,
      expectedAuthGeneration: passkeyAddition.authGeneration,
      expiresAt: futureMonth,
    })).resolves.toBe(true);
    await insertApiToken({
      userId: suspendedUserId,
      name: "Synthetic personal token",
      tokenHash: personalTokenHash,
      tokenPrefix: "isj_test_suspend",
      scopes: ["jobs:read"],
      expiresAt: futureMonth,
    });
    await insertOAuthClient({
      clientId: suspensionOauthClientId,
      clientName: "Suspension integration client",
      redirectUris: ["http://127.0.0.1/callback"],
    });
    await insertOAuthAuthorizationCode({
      codeHash,
      clientId: suspensionOauthClientId,
      userId: suspendedUserId,
      redirectUri: "http://127.0.0.1/callback",
      codeChallenge: "s".repeat(43),
      scopes: ["tracker:read"],
      resource: "http://localhost:3000/mcp",
      expiresAt: futureHour,
    });
    await exchangeOAuthAuthorizationCode({
      codeHash,
      clientId: suspensionOauthClientId,
      clientName: "Suspension integration client",
      redirectUri: "http://127.0.0.1/callback",
      codeChallenge: "s".repeat(43),
      requestedResource: "http://localhost:3000/mcp",
      accessTokenHash,
      accessTokenPrefix: "isj_oauth_suspend",
      accessExpiresAt: futureHour,
      refreshTokenHash,
      refreshFamilyId: familyId,
      refreshExpiresAt: futureMonth,
    });
    await storeWebAuthnChallenge({
      tokenHash: challengeHash,
      challenge: "synthetic-challenge",
      ceremony: "registration",
      pendingUserId: suspendedUserId,
      pendingName: "Integration Account",
      pendingAuthGeneration: passkeyAddition.authGeneration,
      returnTo: "/dashboard/settings",
      expiresAt: futureHour,
    });

    const [beforeSuspension] = await sql`
      select updated_at from users where id = ${suspendedUserId}
    `;
    await setUserSuspensionByAdmin({
      actorId: adminId,
      targetUserId: suspendedUserId,
      expectedUpdatedAt: asIsoTimestamp(beforeSuspension.updated_at),
      suspended: true,
    });

    await expect(findUserBySessionTokenHash(sessionHash)).resolves.toBeUndefined();
    await expect(findPasswordCredentialByUsername(username)).resolves.toBeUndefined();
    await expect(findPasskeyCredential(passkeyId)).resolves.toBeUndefined();
    await expect(findApiTokenByHash(personalTokenHash)).resolves.toBeUndefined();
    await expect(rotateOAuthRefreshToken({
      currentTokenHash: refreshTokenHash,
      clientId: suspensionOauthClientId,
      accessTokenHash: digest(`${runId}:suspension:blocked-access`),
      accessTokenPrefix: "isj_oauth_blocked",
      accessExpiresAt: futureHour,
      refreshTokenHash: digest(`${runId}:suspension:blocked-refresh`),
      refreshExpiresAt: futureMonth,
    })).resolves.toBeUndefined();

    const [revocation] = await sql`
      select
        (select count(*)::integer from sessions where user_id = ${suspendedUserId}) as sessions,
        (select count(*) filter (where revoked_at is null)::integer from api_tokens where user_id = ${suspendedUserId}) as active_api_tokens,
        (select count(*) filter (where revoked_at is null)::integer from oauth_refresh_tokens where user_id = ${suspendedUserId}) as active_refresh_tokens,
        (select count(*)::integer from oauth_authorization_codes where user_id = ${suspendedUserId}) as authorization_codes,
        (select count(*)::integer from webauthn_challenges where pending_user_id = ${suspendedUserId}) as challenges
    `;
    expect(revocation).toMatchObject({
      sessions: 0,
      active_api_tokens: 0,
      active_refresh_tokens: 0,
      authorization_codes: 0,
      challenges: 0,
    });

    const [afterSuspension] = await sql`
      select updated_at from users where id = ${suspendedUserId}
    `;
    await setUserSuspensionByAdmin({
      actorId: adminId,
      targetUserId: suspendedUserId,
      expectedUpdatedAt: asIsoTimestamp(afterSuspension.updated_at),
      suspended: false,
    });

    await expect(findPasswordCredentialByUsername(username)).resolves.toMatchObject({
      userId: suspendedUserId,
    });
    await expect(findPasskeyCredential(passkeyId)).resolves.toMatchObject({
      userId: suspendedUserId,
    });
    await expect(findApiTokenByHash(personalTokenHash)).resolves.toBeUndefined();
    const [auditCount] = await sql`
      select count(*)::integer as count
      from audit_log
      where actor_id = ${adminId}
        and entity_id = ${suspendedUserId}
        and action in ('user.suspended', 'user.reactivated')
    `;
    expect(auditCount.count).toBe(2);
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

  it("persists the full tracker CRUD and event lifecycle with owner scoping", async () => {
    const created = await insertApplication({
      id: `app_${runId.slice(0, 8)}`,
      userId: actorId,
      seasonId: matchingSeasonId,
      externalTitle: "External integration role",
      externalOrganization: "Integration Organization",
      externalUrl: "https://example.test/integration-role",
      status: "saved",
      priority: "medium",
      deadline: "",
      notes: "Initial note",
      auditAction: "application.created",
    });
    expect(created).toMatchObject({
      seasonSlug: matchingSeasonSlug,
      seasonName: `${matchingSeasonSlug}-${String(firstIntegrationSeasonYear + 1).slice(-2)} Job Market`,
    });

    const otherSeasonApplication = await insertApplication({
      id: `app_other_${runId.slice(0, 8)}`,
      userId: actorId,
      seasonId: otherSeasonId,
      externalTitle: "Other season integration role",
      externalOrganization: "Integration Organization",
      externalUrl: "https://example.test/other-season-integration-role",
      status: "saved",
      priority: "medium",
      deadline: "",
      notes: "",
      auditAction: "application.created",
    });
    const matchingSeasonApplications = await listApplicationsForUser(actorId, {
      seasonSlug: matchingSeasonSlug,
    });
    expect(matchingSeasonApplications.map((application) => application.id)).toContain(created.id);
    expect(matchingSeasonApplications.map((application) => application.id)).not.toContain(
      otherSeasonApplication.id,
    );

    await expect(
      updateApplicationForUser({
        applicationId: created.id,
        userId: actorId,
        patch: { status: "applied", priority: "high", notes: "Submitted" },
      }),
    ).resolves.toMatchObject({ status: "applied", priority: "high", notes: "Submitted" });
    await expect(
      insertApplicationEventForUser({
        applicationId: created.id,
        userId: actorId,
        event: { eventType: "follow_up", body: "Send a follow-up note" },
      }),
    ).resolves.toMatchObject({ applicationId: created.id, eventType: "follow_up" });
    await expect(listApplicationEvents(created.id, actorId)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ eventType: "follow_up" })]),
    );
    await expect(deleteApplicationForUser(created.id, actorId)).resolves.toMatchObject({
      id: created.id,
    });
    await expect(
      deleteApplicationForUser(otherSeasonApplication.id, actorId),
    ).resolves.toMatchObject({ id: otherSeasonApplication.id });
    const [remaining] = await sql`
      select count(*)::integer as count from applications where id = ${created.id}
    `;
    expect(remaining.count).toBe(0);
  });

  it("derives seasons for legacy application inserts that omit season_id", async () => {
    const legacyPublicApplicationId = randomUUID();
    const legacyExternalApplicationId = randomUUID();
    const legacyFallbackApplicationId = randomUUID();
    const explicitSeasonApplicationId = randomUUID();
    const [publicApplication] = await sql`
      insert into applications (id, user_id, job_id, status, priority)
      values (${legacyPublicApplicationId}, ${actorId}, ${matchingJobId}, 'saved', 'medium')
      returning season_id
    `;
    const [externalApplication] = await sql`
      insert into applications (
        id,
        user_id,
        external_title,
        external_organization,
        status,
        priority,
        created_at
      )
      values (
        ${legacyExternalApplicationId},
        ${actorId},
        'Legacy external role',
        'Legacy Integration University',
        'saved',
        'medium',
        ${`${matchingSeasonStartsOn}T12:00:00.000Z`}
      )
      returning season_id
    `;
    const [fallbackApplication] = await sql`
      insert into applications (
        id,
        user_id,
        external_title,
        external_organization,
        status,
        priority,
        created_at
      )
      values (
        ${legacyFallbackApplicationId},
        ${actorId},
        'Legacy fallback role',
        'Legacy Integration University',
        'saved',
        'medium',
        ${`${fallbackSeasonSlug}-06-15T12:00:00.000Z`}
      )
      returning season_id
    `;
    const [explicitSeasonApplication] = await sql`
      insert into applications (
        id,
        user_id,
        season_id,
        external_title,
        external_organization,
        status,
        priority,
        created_at
      )
      values (
        ${explicitSeasonApplicationId},
        ${actorId},
        ${otherSeasonId},
        'Explicit season role',
        'Legacy Integration University',
        'saved',
        'medium',
        ${`${matchingSeasonStartsOn}T12:00:00.000Z`}
      )
      returning season_id
    `;

    expect(String(publicApplication.season_id)).toBe(matchingSeasonId);
    expect(String(externalApplication.season_id)).toBe(matchingSeasonId);
    expect(String(fallbackApplication.season_id)).toBe(fallbackSeasonId);
    expect(String(explicitSeasonApplication.season_id)).toBe(otherSeasonId);

    await sql`
      delete from applications
      where id in (
        ${legacyPublicApplicationId},
        ${legacyExternalApplicationId},
        ${legacyFallbackApplicationId},
        ${explicitSeasonApplicationId}
      )
    `;
  });

  it("derives a public application season while holding the job row stable", async () => {
    const created = await ensureApplicationForPublicJob({
      id: `app_public_${runId.slice(0, 8)}`,
      userId: actorId,
      jobId: historyJobId,
      externalTitle: "",
      externalOrganization: "",
      externalUrl: "",
      status: "saved",
      priority: "medium",
      deadline: "",
      notes: "",
      auditAction: "application.created",
    });

    expect(created).toMatchObject({
      jobId: historyJobId,
      seasonSlug: editedHistorySeasonSlug,
    });
    const [stored] = await sql`
      select applications.season_id, jobs.season_id as job_season_id
      from applications
      join jobs on jobs.id = applications.job_id
      where applications.id = ${created.id}
    `;
    expect(String(stored.season_id)).toBe(historySeasonId);
    expect(String(stored.job_season_id)).toBe(historySeasonId);

    await expect(deleteApplicationForUser(created.id, actorId)).resolves.toMatchObject({
      id: created.id,
    });
  });

  it("atomically exchanges, rotates, and replay-revokes an OAuth token family", async () => {
    await insertOAuthClient({
      clientId: oauthClientId,
      clientName: "Integration MCP client",
      redirectUris: ["http://127.0.0.1/callback"],
    });
    const codeHash = digest(`${runId}:code`);
    const challenge = "c".repeat(43);
    const firstAccessHash = digest(`${runId}:access:1`);
    const firstRefreshHash = digest(`${runId}:refresh:1`);
    const secondAccessHash = digest(`${runId}:access:2`);
    const secondRefreshHash = digest(`${runId}:refresh:2`);
    const familyId = randomUUID();
    const futureHour = new Date(Date.now() + 60 * 60 * 1000);
    const futureMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await insertOAuthAuthorizationCode({
      codeHash,
      clientId: oauthClientId,
      userId: actorId,
      redirectUri: "http://127.0.0.1:49152/callback",
      codeChallenge: challenge,
      scopes: ["tracker:read", "tracker:write"],
      resource: "http://localhost:3000/mcp",
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });
    await expect(
      exchangeOAuthAuthorizationCode({
        codeHash,
        clientId: oauthClientId,
        clientName: "Integration MCP client",
        redirectUri: "http://127.0.0.1:49152/callback",
        codeChallenge: challenge,
        requestedResource: "http://localhost:3000/mcp",
        accessTokenHash: firstAccessHash,
        accessTokenPrefix: "isj_oauth_first",
        accessExpiresAt: futureHour,
        refreshTokenHash: firstRefreshHash,
        refreshFamilyId: familyId,
        refreshExpiresAt: futureMonth,
      }),
    ).resolves.toMatchObject({ userId: actorId, resource: "http://localhost:3000/mcp" });

    await expect(
      rotateOAuthRefreshToken({
        currentTokenHash: firstRefreshHash,
        clientId: oauthClientId,
        accessTokenHash: secondAccessHash,
        accessTokenPrefix: "isj_oauth_second",
        accessExpiresAt: futureHour,
        refreshTokenHash: secondRefreshHash,
        refreshExpiresAt: futureMonth,
      }),
    ).resolves.toMatchObject({ familyId });

    await expect(
      rotateOAuthRefreshToken({
        currentTokenHash: firstRefreshHash,
        clientId: oauthClientId,
        accessTokenHash: digest(`${runId}:access:replay`),
        accessTokenPrefix: "isj_oauth_replay",
        accessExpiresAt: futureHour,
        refreshTokenHash: digest(`${runId}:refresh:replay`),
        refreshExpiresAt: futureMonth,
      }),
    ).resolves.toBeUndefined();

    const [family] = await sql`
      select
        count(*) filter (where revoked_at is null)::integer as active_refresh_tokens,
        count(*)::integer as refresh_tokens
      from oauth_refresh_tokens
      where family_id = ${familyId}
    `;
    const [access] = await sql`
      select count(*) filter (where revoked_at is null)::integer as active_access_tokens
      from api_tokens
      where oauth_refresh_family_id = ${familyId}
    `;
    expect(family).toMatchObject({ active_refresh_tokens: 0, refresh_tokens: 2 });
    expect(access.active_access_tokens).toBe(0);
  });

  for (const revokeKind of ["owner", "access", "refresh", "replay"] as const) {
    for (const firstOperation of ["rotation", "revocation"] as const) {
      it(`serializes concurrent OAuth ${revokeKind} revocation with ${firstOperation} first`, async () => {
        const caseId = randomUUID().replaceAll("-", "");
        const clientId = `isj_client_${caseId}`;
        const familyId = randomUUID();
        const hash = (kind: string, generation: number) => digest(`${caseId}:${kind}:${generation}`);
        const futureHour = new Date(Date.now() + 60 * 60 * 1000);
        const futureMonth = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
        const rotationInput = (generation: number) => ({
          currentTokenHash: hash("refresh", generation),
          clientId,
          accessTokenHash: hash("access", generation + 1),
          accessTokenPrefix: "isj_oauth_review",
          accessExpiresAt: futureHour,
          refreshTokenHash: hash("refresh", generation + 1),
          refreshExpiresAt: futureMonth,
        });
        await insertOAuthClient({
          clientId,
          clientName: "Concurrent OAuth integration client",
          redirectUris: ["https://client.example.test/callback"],
        });
        await insertOAuthAuthorizationCode({
          codeHash: hash("code", 0),
          clientId,
          userId: actorId,
          redirectUri: "https://client.example.test/callback",
          codeChallenge: "c".repeat(43),
          scopes: ["tracker:read"],
          resource: "https://isjobs.example.test/mcp",
          expiresAt: futureHour,
        });
        await exchangeOAuthAuthorizationCode({
          codeHash: hash("code", 0),
          clientId,
          clientName: "Concurrent OAuth integration client",
          redirectUri: "https://client.example.test/callback",
          codeChallenge: "c".repeat(43),
          accessTokenHash: hash("access", 0),
          accessTokenPrefix: "isj_oauth_review",
          accessExpiresAt: futureHour,
          refreshTokenHash: hash("refresh", 0),
          refreshFamilyId: familyId,
          refreshExpiresAt: futureMonth,
        });
        await rotateOAuthRefreshToken(rotationInput(0));
        const [firstAccess] = await sql`select id from api_tokens where token_hash = ${hash("access", 0)}`;
        const revoke = () => {
          switch (revokeKind) {
            case "owner": return revokeApiToken(String(firstAccess.id), actorId);
            case "access": return revokeApiTokenByHash(hash("access", 0), clientId);
            case "refresh": return revokeOAuthRefreshTokenByHash(hash("refresh", 0), clientId);
            case "replay": return rotateOAuthRefreshToken(rotationInput(0));
          }
        };

        // A test-only trigger pauses the first real mutation inside its
        // transaction. Observe actual lock waits before allowing it to finish;
        // no sleeps or application hooks determine the interleaving.
        const triggerName = `oauth_pause_${caseId}`;
        const advisoryKey = Number.parseInt(caseId.slice(0, 12), 16);
        const table = firstOperation === "rotation" ? "api_tokens" : "oauth_refresh_tokens";
        const operation = firstOperation === "rotation" ? "insert" : "update";
        const pausedHash = firstOperation === "rotation" ? hash("access", 2) : hash("refresh", 0);
        await sql.unsafe(`
          create function ${triggerName}() returns trigger language plpgsql as $test$
          begin
            perform pg_advisory_xact_lock(${advisoryKey}::bigint);
            return new;
          end
          $test$;
          create trigger ${triggerName} before ${operation} on ${table}
          for each row when (new.token_hash = '${pausedHash}')
          execute function ${triggerName}();
        `);
        const barrier = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
        const locked = deferred<number>();
        const released = deferred<void>();
        let first: Promise<unknown> | undefined;
        let second: Promise<unknown> | undefined;
        const holding = barrier.begin(async (transaction) => {
          await transaction`select pg_advisory_xact_lock(${advisoryKey}::bigint)`;
          const [backend] = await transaction`select pg_backend_pid() as pid`;
          locked.resolve(Number(backend.pid));
          await released.promise;
        });
        try {
          const barrierPid = await locked.promise;
          first = firstOperation === "rotation" ? rotateOAuthRefreshToken(rotationInput(1)) : revoke();
          void first.catch(() => undefined);
          const firstPid = await waitForBlockedBackend(sql, barrierPid);
          // Node's normal max-one pool serializes callers before they reach
          // Postgres. A distinct application_name selects a separate real pool
          // to model concurrent Worker requests, whose pools are request-local.
          const originalUrl = process.env.DATABASE_URL!;
          const concurrentUrl = new URL(originalUrl);
          concurrentUrl.searchParams.set("application_name", `oauth_concurrent_${caseId}`);
          process.env.DATABASE_URL = concurrentUrl.toString();
          try {
            second = firstOperation === "rotation" ? revoke() : rotateOAuthRefreshToken(rotationInput(1));
          } finally {
            process.env.DATABASE_URL = originalUrl;
          }
          void second.catch(() => undefined);
          await waitForBlockedBackend(sql, firstPid);
          released.resolve();
          await holding;
          const results = await Promise.all([first, second]);
          expect(results[firstOperation === "rotation" ? 1 : 0]).toBe(
            revokeKind === "replay" ? undefined : true,
          );
          if (firstOperation === "revocation") {
            expect(results[1]).toBeUndefined();
          }

          // A successor issued by the overlapping rotation must not survive
          // revocation or restore access after the operation reports success.
          await expect(rotateOAuthRefreshToken(rotationInput(2))).resolves.toBeUndefined();
          const [counts] = await sql`
            select
              (select count(*)::integer from oauth_refresh_tokens
               where family_id = ${familyId} and revoked_at is null) as refresh,
              (select count(*)::integer from api_tokens
               where oauth_refresh_family_id = ${familyId} and revoked_at is null) as access
          `;
          expect(counts).toMatchObject({ refresh: 0, access: 0 });
        } finally {
          released.resolve();
          await Promise.allSettled([holding, first, second]);
          await barrier.end();
          await sql.unsafe(`drop trigger ${triggerName} on ${table}; drop function ${triggerName}();`);
          await sql`delete from oauth_clients where client_id = ${clientId}`;
        }
      });
    }
  }
});

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

async function waitForBlockedBackend(sql: postgres.Sql, blockerPid: number): Promise<number> {
  let blockedPid = 0;
  await expect.poll(async () => {
    const [backend] = await sql`
      select pid
      from pg_stat_activity
      where datname = current_database()
        and ${blockerPid}::integer = any(pg_blocking_pids(pid))
    `;
    blockedPid = Number(backend?.pid ?? 0);
    return blockedPid;
  }, { timeout: 3000, interval: 10 }).toBeGreaterThan(0);
  return blockedPid;
}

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
    applicationUrl: `https://apply.example.test/${runId}/concurrent-submission`,
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-15",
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

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

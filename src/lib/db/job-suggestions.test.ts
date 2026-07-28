import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiPrincipal } from "@/lib/api-auth";
import type { PublicUser } from "@/lib/db/types";

type MockRows = Array<Record<string, unknown>>;
type MockPendingQuery = Promise<MockRows> & {
  __mockSqlQuery: true;
  strings: TemplateStringsArray;
  values: unknown[];
};
type MockSql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => MockPendingQuery;

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{
    operation: "read" | "transaction";
    query: string;
    values: unknown[];
  }>,
  operations: [] as string[],
  rowQueue: [] as Array<MockRows | Error>,
  updateJobByActorInTransaction: vi.fn(),
}));

vi.mock("@/lib/db/client", () => {
  function renderQuery(
    strings: TemplateStringsArray,
    values: unknown[],
  ): { query: string; values: unknown[] } {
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
  }

  function makeSql(operation: "read" | "transaction"): MockSql {
    return ((
      strings: TemplateStringsArray,
      ...values: unknown[]
    ): MockPendingQuery => {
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
            mocks.calls.push({ operation, ...rendered });
            const rows = mocks.rowQueue.shift() ?? [];
            if (rows instanceof Error) throw rows;
            return rows;
          });
          return execution.then(
            onfulfilled ?? undefined,
            onrejected ?? undefined,
          );
        },
      } as unknown as MockPendingQuery;
      return pendingQuery;
    }) as MockSql;
  }

  return {
    executeQueryWithDeadline: (
      operation: string,
      callback: (sql: MockSql) => Promise<unknown>,
    ) => {
      mocks.operations.push(operation);
      return callback(makeSql("read"));
    },
    withFreshTransaction: (
      operation: string,
      callback: (sql: MockSql) => Promise<unknown>,
    ) => {
      mocks.operations.push(operation);
      return callback(makeSql("transaction"));
    },
  };
});

vi.mock("@/lib/db/queries", () => ({
  updateJobByActorInTransaction:
    mocks.updateJobByActorInTransaction,
}));

import {
  insertJobEditSuggestion,
  listPendingJobEditSuggestionQueueSources,
  listPendingJobEditSuggestionReviewSources,
  reviewJobEditSuggestionInDatabase,
} from "@/lib/db/job-suggestions";

describe("job edit suggestion database operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.calls = [];
    mocks.operations = [];
    mocks.rowQueue = [];
    mocks.updateJobByActorInTransaction.mockResolvedValue({
      slug: "associate-professor-example-university",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
    });
  });

  describe("submission", () => {
    it("snapshots personal-token provenance, locks the published job before insert, and writes a minimal private audit", async () => {
      mocks.rowQueue = [
        [{
          id: tokenId,
          user_id: userId,
          name: "Research agent",
          token_kind: "personal",
          oauth_client_id: null,
          client_name: null,
        }],
        [],
        [{
          pending_for_job: 0,
          pending_total: 2,
          submitted_last_day: 4,
        }],
        [{ id: jobId }],
        [makeSuggestionRow()],
        [],
      ];

      await expect(
        insertJobEditSuggestion(makeInsertInput()),
      ).resolves.toMatchObject({
        id: suggestionId,
        sourceKind: "personal_token",
        sourceLabel: "Research agent",
        sourceOAuthClientId: null,
      });

      expect(mocks.operations).toEqual(["job-suggestions.submit"]);
      expect(mocks.calls[0].query).toContain(
        "for update of api_tokens, users",
      );
      expect(mocks.calls[0].query).toContain(
        "api_tokens.revoked_at is null",
      );
      expect(mocks.calls[0].query).toContain(
        "users.suspended_at is null",
      );

      const publishedLockIndex = mocks.calls.findIndex((call) =>
        call.query.includes("for share"));
      const insertIndex = mocks.calls.findIndex((call) =>
        call.query.includes("insert into job_edit_suggestions"));
      expect(publishedLockIndex).toBeGreaterThan(-1);
      expect(insertIndex).toBeGreaterThan(publishedLockIndex);
      expect(mocks.calls[publishedLockIndex].query).toContain(
        "status = 'published'",
      );

      const insert = mocks.calls[insertIndex];
      expect(insert.values).toContain("personal_token");
      expect(insert.values).toContain("Research agent");

      const audit = mocks.calls.at(-1);
      expect(audit?.query).toContain("insert into audit_log");
      const metadata = String(audit?.values.at(-1));
      expect(JSON.parse(metadata)).toEqual({
        jobId,
        fields: ["positionName"],
        sourceKind: "personal_token",
      });
      expect(metadata).not.toContain("The official posting");
      expect(metadata).not.toContain("https://example.edu/evidence");
      expect(metadata).not.toContain("Research agent");
      expect(metadata).not.toContain(tokenId);
      expect(metadata).not.toContain("request-hash");
    });

    it("snapshots the OAuth client label and client identifier", async () => {
      mocks.rowQueue = [
        [{
          id: tokenId,
          user_id: userId,
          name: "OAuth access token",
          token_kind: "oauth_access",
          oauth_client_id: "client_1234567890abcdef",
          client_name: "Metadata verifier",
        }],
        [],
        [{
          pending_for_job: 0,
          pending_total: 0,
          submitted_last_day: 0,
        }],
        [{ id: jobId }],
        [makeSuggestionRow({
          source_kind: "oauth_access",
          source_label: "Metadata verifier",
          source_oauth_client_id: "client_1234567890abcdef",
        })],
        [],
      ];

      await expect(
        insertJobEditSuggestion(makeInsertInput({
          principal: makePrincipal({
            tokenKind: "oauth_access",
            oauthClientId: "client_1234567890abcdef",
          }),
        })),
      ).resolves.toMatchObject({
        sourceKind: "oauth_access",
        sourceLabel: "Metadata verifier",
        sourceOAuthClientId: "client_1234567890abcdef",
      });

      const insert = mocks.calls.find((call) =>
        call.query.includes("insert into job_edit_suggestions"));
      expect(insert?.values).toContain("oauth_access");
      expect(insert?.values).toContain("Metadata verifier");
      expect(insert?.values).toContain("client_1234567890abcdef");
    });

    it("returns an identical external-ID replay without checking quotas or inserting", async () => {
      mocks.rowQueue = [
        [makeSourceRow()],
        [makeSuggestionRow({
          external_id: "agent-run-42",
          request_hash: "request-hash",
        })],
      ];

      const result = await insertJobEditSuggestion(
        makeInsertInput({ externalId: "agent-run-42" }),
      );

      expect(result.id).toBe(suggestionId);
      expect(mocks.calls).toHaveLength(2);
      expect(mocks.calls[1].query).toContain(
        "job_edit_suggestions.external_id",
      );
      expect(mocks.calls.some((call) =>
        call.query.includes("insert into job_edit_suggestions"))).toBe(false);
    });

    it("rejects reuse of an external ID for a different request", async () => {
      mocks.rowQueue = [
        [makeSourceRow()],
        [makeSuggestionRow({
          external_id: "agent-run-42",
          request_hash: "different-request",
        })],
      ];

      await expect(
        insertJobEditSuggestion(
          makeInsertInput({ externalId: "agent-run-42" }),
        ),
      ).rejects.toMatchObject({
        code: "idempotency_conflict",
      });
      expect(mocks.calls).toHaveLength(2);
    });

    it.each([
      { pending_for_job: 3, pending_total: 3, submitted_last_day: 3 },
      { pending_for_job: 0, pending_total: 50, submitted_last_day: 50 },
      { pending_for_job: 0, pending_total: 0, submitted_last_day: 200 },
    ])("maps an exhausted submission quota to rate_limited (%o)", async (
      quota,
    ) => {
      mocks.rowQueue = [
        [makeSourceRow()],
        [],
        [quota],
      ];

      await expect(
        insertJobEditSuggestion(makeInsertInput()),
      ).rejects.toMatchObject({
        code: "rate_limited",
      });
      expect(mocks.calls.some((call) =>
        call.query.includes("for share"))).toBe(false);
    });

    it("fails cleanly when the job is no longer published after quota checks", async () => {
      mocks.rowQueue = [
        [makeSourceRow()],
        [],
        [{
          pending_for_job: 0,
          pending_total: 0,
          submitted_last_day: 0,
        }],
        [],
      ];

      await expect(
        insertJobEditSuggestion(makeInsertInput()),
      ).rejects.toMatchObject({
        code: "not_found",
        message: "Published job not found.",
      });
      expect(mocks.calls.at(-1)?.query).toContain("for share");
      expect(mocks.calls.some((call) =>
        call.query.includes("insert into job_edit_suggestions"))).toBe(false);
    });
  });

  describe("moderator reads", () => {
    it("scopes pending suggestions to an active per-season moderator and maps only public current job values", async () => {
      mocks.rowQueue = [[makeSuggestionRow({
        current_position_name: "Assistant Professor",
        current_university: "Example University",
        current_school_department: "Information Systems",
        current_url: "https://example.edu/jobs/assistant",
        current_application_url: "https://apply.example.edu/assistant",
        current_job_types: ["Assistant Professor"],
        current_tenure_track: "tenure_track",
        current_deadline: "2026-10-01",
        current_deadline_is_priority: false,
        current_posted_on: "2026-07-01",
        current_region: "North America",
        current_university_id: universityId,
        current_season_id: seasonId,
        current_season_slug: "2026",
        destination_authorized: true,
        university_target_valid: true,
        season_target_valid: true,
      })]];

      const [source] = await listPendingJobEditSuggestionReviewSources(
        makeActor("member"),
        jobId,
      );

      expect(source.currentValues).toEqual({
        positionName: "Assistant Professor",
        university: "Example University",
        schoolDepartment: "Information Systems",
        url: "https://example.edu/jobs/assistant",
        applicationUrl: "https://apply.example.edu/assistant",
        type: ["Assistant Professor"],
        tenureTrack: "tenure_track",
        deadline: "2026-10-01",
        deadlineIsPriority: false,
        postedOn: "2026-07-01",
        region: "North America",
        seasonSlug: "2026",
      });
      expect(source.destinationAuthorized).toBe(true);
      expect(source.currentUniversityId).toBe(universityId);
      expect(source.currentSeasonId).toBe(seasonId);
      expect(source.universityTargetValid).toBe(true);
      expect(source.seasonTargetValid).toBe(true);

      const call = mocks.calls[0];
      expect(call.query).toContain(
        "job_edit_suggestions.status = 'pending'",
      );
      expect(call.query).toContain("jobs.status = 'published'");
      expect(call.query).toContain("from season_moderators");
      expect(call.query).toContain("users.suspended_at is null");
      expect(call.query).toContain(
        "job_edit_suggestions.proposed_changes ->> 'seasonSlug'",
      );
      expect(call.query).toContain(
        "job_edit_suggestions.base_values ->> 'region'",
      );
      expect(call.query).toContain(
        "order by job_edit_suggestions.submitted_at",
      );
      expect(call.values).toContain(jobId);
      expect(call.values).toContain(userId);
      expect(mocks.operations).toEqual(["moderation.job-suggestions"]);
    });

    it("lists the authorized cross-job queue oldest first with bounded pagination", async () => {
      mocks.rowQueue = [[makeSuggestionRow({
        current_position_name: "Assistant Professor",
        current_university: "Example University",
        current_school_department: "Information Systems",
        current_url: "https://example.edu/jobs/assistant",
        current_application_url: "",
        current_job_types: ["Assistant Professor"],
        current_tenure_track: "tenure_track",
        current_deadline: null,
        current_deadline_is_priority: false,
        current_posted_on: null,
        current_region: "North America",
        current_university_id: universityId,
        current_season_id: seasonId,
        current_season_slug: "2026",
        destination_authorized: true,
        university_target_valid: true,
        season_target_valid: true,
      })]];

      const [source] = await listPendingJobEditSuggestionQueueSources(
        makeActor("member"),
        { limit: 1_000, offset: 20_000 },
      );

      expect(source.suggestion.jobId).toBe(jobId);
      const call = mocks.calls[0];
      expect(call.query).not.toContain(
        "job_edit_suggestions.job_id =",
      );
      expect(call.query).toContain(
        "order by job_edit_suggestions.submitted_at, job_edit_suggestions.id",
      );
      expect(call.query).toContain("limit $");
      expect(call.query).toContain("offset $");
      expect(call.values).toContain(userId);
      expect(call.values).toContain(100);
      expect(call.values).toContain(10_000);
      expect(mocks.operations).toEqual([
        "moderation.job-suggestion-queue",
      ]);
    });
  });

  describe("review", () => {
    it("declines all proposed fields and keeps the review note out of audit metadata", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: {
            positionName: "Associate Professor",
            deadline: "2026-11-01",
          },
          base_values: {
            positionName: "Assistant Professor",
            deadline: "2026-10-01",
          },
        })],
        [],
        [],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "decline",
          reason: "insufficient_evidence",
          note: "The submitted quote does not support the proposed deadline.",
        }),
      ).resolves.toEqual({
        suggestionId,
        status: "declined",
        changedJob: false,
        slug: "assistant-professor",
        previousSeasonSlug: "2026",
        nextSeasonSlug: "2026",
        appliedFields: [],
        declinedFields: ["positionName", "deadline"],
      });

      const resolution = mocks.calls.at(-2);
      expect(resolution?.query).toContain("status = 'declined'");
      expect(resolution?.values).toContain("insufficient_evidence");
      expect(resolution?.values).toContain(
        "The submitted quote does not support the proposed deadline.",
      );
      const metadata = String(mocks.calls.at(-1)?.values.at(-1));
      expect(JSON.parse(metadata)).toEqual({
        jobId,
        fields: ["positionName", "deadline"],
        reason: "insufficient_evidence",
      });
      expect(metadata).not.toContain("submitted quote");
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
    });

    it("rejects an accepted field whose current value diverged from both base and proposal", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow({
          position_name: "Full Professor",
        })],
        [makeSuggestionRow()],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["positionName"],
        }),
      ).rejects.toMatchObject({
        code: "suggestion_conflict",
      });
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
      expect(mocks.calls).toHaveLength(3);
    });

    it("rejects a university-group edit when the job relationship changed without a public-value change", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow({ university_id: universityId })],
        [makeSuggestionRow({
          proposed_changes: { region: "Europe" },
          base_values: {
            university: "Example University",
            region: "North America",
          },
          base_university_id: null,
        })],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["region"],
        }),
      ).rejects.toMatchObject({ code: "suggestion_conflict" });
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
    });

    it("rejects catalog drift and locks a canonical target during review", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: {
            university: "Target University",
            region: "Europe",
          },
          base_values: {
            university: "Example University",
            region: "North America",
          },
          proposed_university_id: targetUniversityId,
        })],
        [{
          id: targetUniversityId,
          name: "Renamed Target University",
          region: "Europe",
        }],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["university", "region"],
        }),
      ).rejects.toMatchObject({ code: "suggestion_conflict" });
      expect(mocks.calls.at(-1)?.query).toContain("for share");
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
    });

    it("rejects a hidden canonical-region drift when region was a no-op at submission", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: {
            university: "Target University",
          },
          base_values: {
            university: "Example University",
            region: "North America",
          },
          proposed_university_id: targetUniversityId,
        })],
        [{
          id: targetUniversityId,
          name: "Target University",
          region: "Europe",
        }],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["university"],
        }),
      ).rejects.toMatchObject({ code: "suggestion_conflict" });
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
    });

    it("pins an omitted no-op canonical region to its captured base value", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: {
            university: "Target University",
          },
          base_values: {
            university: "Example University",
            region: "North America",
          },
          proposed_university_id: targetUniversityId,
        })],
        [{
          id: targetUniversityId,
          name: "Target University",
          region: "North America",
        }],
        [],
        [],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["university"],
        }),
      ).resolves.toMatchObject({
        status: "accepted",
        appliedFields: ["university"],
      });
      expect(mocks.updateJobByActorInTransaction).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({
          input: expect.objectContaining({
            universityId: targetUniversityId,
            university: "Target University",
            region: "North America",
          }),
        }),
      );
    });

    it.each([
      {
        label: "linked",
        currentUniversityId: universityId,
        baseUniversityId: universityId,
      },
      {
        label: "unlinked",
        currentUniversityId: null,
        baseUniversityId: null,
      },
    ])(
      "accepts a $label job's raw university proposal with the unlink sentinel",
      async ({ currentUniversityId, baseUniversityId }) => {
        mocks.rowQueue = [
          [{ job_id: jobId }],
          [makeLockedJobRow({ university_id: currentUniversityId })],
          [makeSuggestionRow({
            proposed_changes: {
              university: "Independent Institute",
            },
            base_values: {
              university: "Example University",
              region: "North America",
            },
            base_university_id: baseUniversityId,
            proposed_university_id: null,
          })],
          [],
          [],
        ];

        await expect(
          reviewJobEditSuggestionInDatabase(makeActor(), {
            suggestionId,
            decision: "accept",
            fields: ["university"],
          }),
        ).resolves.toMatchObject({
          status: "accepted",
          appliedFields: ["university"],
        });
        expect(mocks.updateJobByActorInTransaction).toHaveBeenCalledWith(
          expect.any(Function),
          expect.objectContaining({
            input: expect.objectContaining({
              universityId: "",
              university: "Independent Institute",
            }),
          }),
        );
      },
    );

    it("revalidates stored selected values against current domain rules", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: { positionName: "A" },
          base_values: { positionName: "Assistant Professor" },
        })],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["positionName"],
        }),
      ).rejects.toMatchObject({ code: "validation_error" });
      expect(mocks.updateJobByActorInTransaction).not.toHaveBeenCalled();
    });

    it("fully accepts a safe field through the shared moderator update transaction", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow()],
        [],
        [],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["positionName"],
        }),
      ).resolves.toMatchObject({
        status: "accepted",
        changedJob: true,
        appliedFields: ["positionName"],
        declinedFields: [],
      });
      expect(mocks.updateJobByActorInTransaction).toHaveBeenCalledWith(
        expect.any(Function),
        {
          actor: makeActor(),
          jobId,
          input: { positionName: "Associate Professor" },
          expectedStatus: "published",
          authorizationMode: "moderation",
        },
      );
      const resolution = mocks.calls.at(-2);
      expect(resolution?.query).toContain("status = $");
      expect(resolution?.values).toContain("accepted");
      expect(resolution?.values).toContain(
        JSON.stringify({ positionName: "Associate Professor" }),
      );
    });

    it("partially accepts selected ready fields and records the remaining proposal as declined", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: {
            positionName: "Associate Professor",
            applicationUrl: "https://apply.example.edu/new",
          },
          base_values: {
            positionName: "Assistant Professor",
            applicationUrl: "https://apply.example.edu/assistant",
          },
        })],
        [],
        [],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["positionName"],
        }),
      ).resolves.toMatchObject({
        status: "partially_accepted",
        appliedFields: ["positionName"],
        declinedFields: ["applicationUrl"],
      });
      expect(mocks.calls.at(-2)?.values).toContain(
        "partially_accepted",
      );
      expect(mocks.calls.at(-2)?.values).toContainEqual([
        "applicationUrl",
      ]);
    });

    it("maps a forbidden destination season from the shared updater", async () => {
      mocks.updateJobByActorInTransaction.mockRejectedValueOnce(
        new Error(
          "You do not have permission to move this job to that season",
        ),
      );
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [makeLockedJobRow()],
        [makeSuggestionRow({
          proposed_changes: { seasonSlug: "2027" },
          base_values: { seasonSlug: "2026" },
          proposed_season_id:
            "550e8400-e29b-41d4-a716-446655440106",
        })],
        [{
          id: "550e8400-e29b-41d4-a716-446655440106",
          slug: "2027",
        }],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor("member"), {
          suggestionId,
          decision: "accept",
          fields: ["seasonSlug"],
        }),
      ).rejects.toMatchObject({
        code: "destination_forbidden",
      });
      expect(mocks.updateJobByActorInTransaction).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({
          input: {
            seasonId: "550e8400-e29b-41d4-a716-446655440106",
          },
          authorizationMode: "moderation",
        }),
      );
    });

    it("maps a missing authorized job lock to forbidden before locking the suggestion", async () => {
      mocks.rowQueue = [
        [{ job_id: jobId }],
        [],
      ];

      await expect(
        reviewJobEditSuggestionInDatabase(makeActor("member"), {
          suggestionId,
          decision: "decline",
          reason: "incorrect",
          note: "",
        }),
      ).rejects.toMatchObject({
        code: "forbidden",
      });
      expect(mocks.calls).toHaveLength(2);
      expect(mocks.calls[1].query).toContain("for update of jobs");
      expect(mocks.calls[1].query).toContain("from season_moderators");
      expect(mocks.calls[1].query).toContain(
        "active_actor.role in ('moderator', 'admin')",
      );
    });

    it("maps authorization and duplicate failures returned by the shared updater", async () => {
      for (const [message, code] of [
        ["Unable to edit this job", "forbidden"],
        [
          "This job appears to already exist in this season",
          "duplicate_job",
        ],
      ] as const) {
        mocks.calls = [];
        mocks.rowQueue = [
          [{ job_id: jobId }],
          [makeLockedJobRow()],
          [makeSuggestionRow()],
        ];
        mocks.updateJobByActorInTransaction.mockRejectedValueOnce(
          new Error(message),
        );

        await expect(
          reviewJobEditSuggestionInDatabase(makeActor(), {
            suggestionId,
            decision: "accept",
            fields: ["positionName"],
          }),
        ).rejects.toMatchObject({ code });
      }
    });
  });
});

const userId = "550e8400-e29b-41d4-a716-446655440101";
const tokenId = "550e8400-e29b-41d4-a716-446655440102";
const jobId = "550e8400-e29b-41d4-a716-446655440103";
const suggestionId = "550e8400-e29b-41d4-a716-446655440104";
const seasonId = "550e8400-e29b-41d4-a716-446655440105";
const universityId = "550e8400-e29b-41d4-a716-446655440107";
const targetUniversityId =
  "550e8400-e29b-41d4-a716-446655440108";
const timestamp = "2026-07-28T10:00:00.000Z";

function makeActor(
  role: PublicUser["role"] = "moderator",
): PublicUser {
  return {
    id: userId,
    name: "Example Moderator",
    role,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function makePrincipal(
  overrides: Partial<ApiPrincipal> = {},
): ApiPrincipal {
  return {
    user: makeActor("member"),
    scopes: ["jobs:suggest"],
    tokenId,
    tokenKind: "personal",
    oauthClientId: null,
    ...overrides,
  };
}

function makeSourceRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: tokenId,
    user_id: userId,
    name: "Research agent",
    token_kind: "personal",
    oauth_client_id: null,
    client_name: null,
    ...overrides,
  };
}

function makeInsertInput(
  overrides: Partial<Parameters<typeof insertJobEditSuggestion>[0]> = {},
): Parameters<typeof insertJobEditSuggestion>[0] {
  return {
    principal: makePrincipal(),
    jobId,
    jobSlug: "assistant-professor",
    proposedChanges: { positionName: "Associate Professor" },
    baseValues: { positionName: "Assistant Professor" },
    derivedFields: [],
    rationale: "The official posting uses the updated title.",
    evidence: [{
      url: "https://example.edu/evidence",
      title: "Official posting",
      quote: "Associate Professor",
    }],
    baseJobUpdatedAt: "2026-07-20T12:00:00.000Z",
    baseUniversityId: null,
    baseSeasonId: "550e8400-e29b-41d4-a716-446655440105",
    proposedUniversityId: null,
    proposedSeasonId: null,
    contentHash: "content-hash",
    requestHash: "request-hash",
    ...overrides,
  };
}

function makeSuggestionRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: suggestionId,
    job_id: jobId,
    job_slug: "assistant-professor",
    status: "pending",
    proposed_changes: { positionName: "Associate Professor" },
    base_values: { positionName: "Assistant Professor" },
    derived_fields: [],
    applied_changes: {},
    declined_fields: [],
    rationale: "The official posting uses the updated title.",
    evidence: [{
      url: "https://example.edu/evidence",
      title: "Official posting",
      quote: "Associate Professor",
    }],
    confidence: null,
    base_job_updated_at: "2026-07-20T12:00:00.000Z",
    content_hash: "content-hash",
    request_hash: "request-hash",
    external_id: null,
    submitted_by_user_id: userId,
    submitted_by_token_id: tokenId,
    source_kind: "personal_token",
    source_label: "Research agent",
    source_oauth_client_id: null,
    review_reason: null,
    review_note: "",
    reviewed_by: null,
    reviewer_name: null,
    reviewed_at: null,
    resolved_at: null,
    submitted_at: timestamp,
    updated_at: timestamp,
    ...overrides,
  };
}

function makeLockedJobRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: jobId,
    slug: "assistant-professor",
    status: "published",
    position_name: "Assistant Professor",
    current_university: "Example University",
    school_department: "Information Systems",
    url: "https://example.edu/jobs/assistant",
    application_url: "https://apply.example.edu/assistant",
    job_types: ["Assistant Professor"],
    tenure_track: "tenure_track",
    deadline: "2026-10-01",
    deadline_is_priority: false,
    posted_on: "2026-07-01",
    current_region: "North America",
    current_season_slug: "2026",
    ...overrides,
  };
}

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiPrincipal } from "@/lib/api-auth";
import { scheduleJobSnapshot } from "@/lib/services/wayback";
import type {
  JobEditSuggestionRecord,
  JobEditSuggestionReviewResult,
  JobRecord,
  PublicUser,
} from "@/lib/db/types";
import {
  createSuggestionContentHash,
  createSuggestionRequestHash,
  type JobSuggestionChanges,
} from "@/lib/job-suggestions";

const mocks = vi.hoisted(() => {
  class MockJobSuggestionDatabaseError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
      this.name = "JobSuggestionDatabaseError";
    }
  }

  return {
    findJobEditSuggestionByExternalId: vi.fn(),
    getPublishedJobSuggestionSubmissionSource: vi.fn(),
    insertJobEditSuggestion: vi.fn(),
    listPendingJobEditSuggestionQueueSources: vi.fn(),
    listPendingJobEditSuggestionReviewSources: vi.fn(),
    normalizePublicJobPatch: vi.fn(),
    reviewJobEditSuggestionInDatabase: vi.fn(),
    JobSuggestionDatabaseError: MockJobSuggestionDatabaseError,
  };
});

vi.mock("@/lib/services/wayback", () => ({ scheduleJobSnapshot: vi.fn() }));

vi.mock("@/lib/app-url", () => ({
  getAppUrl: () => "https://isjobs.test",
}));

vi.mock("@/lib/db/job-suggestions", () => ({
  findJobEditSuggestionByExternalId:
    mocks.findJobEditSuggestionByExternalId,
  getPublishedJobSuggestionSubmissionSource:
    mocks.getPublishedJobSuggestionSubmissionSource,
  insertJobEditSuggestion: mocks.insertJobEditSuggestion,
  listPendingJobEditSuggestionQueueSources:
    mocks.listPendingJobEditSuggestionQueueSources,
  listPendingJobEditSuggestionReviewSources:
    mocks.listPendingJobEditSuggestionReviewSources,
  reviewJobEditSuggestionInDatabase:
    mocks.reviewJobEditSuggestionInDatabase,
  JobSuggestionDatabaseError: mocks.JobSuggestionDatabaseError,
}));

vi.mock("@/lib/services/jobs", () => ({
  normalizePublicJobPatch: mocks.normalizePublicJobPatch,
}));

import { JobSuggestionDatabaseError } from "@/lib/db/job-suggestions";
import {
  listPendingJobEditSuggestionQueueForModerator,
  listPendingJobEditSuggestionsForModerator,
  reviewJobEditSuggestion,
  submitJobEditSuggestion,
} from "@/lib/services/job-suggestions";

const suggestionId = "550e8400-e29b-41d4-a716-446655440301";

describe("job edit suggestion service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findJobEditSuggestionByExternalId.mockResolvedValue(undefined);
    mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
      makeSubmissionSource(),
    );
    mocks.normalizePublicJobPatch.mockResolvedValue({
      patch: { positionName: "Associate Professor" },
      publicChanges: { positionName: "Associate Professor" },
      derivedFields: [],
    });
    mocks.insertJobEditSuggestion.mockResolvedValue(makeSuggestion());
    mocks.listPendingJobEditSuggestionQueueSources.mockResolvedValue([]);
    mocks.listPendingJobEditSuggestionReviewSources.mockResolvedValue([]);
  });

  describe("submission", () => {
    it.each([
      {
        name: "an invalid slug",
        slug: "../private",
        input: makeSubmissionInput(),
      },
      {
        name: "an unknown top-level property",
        slug: "assistant-professor",
        input: { ...makeSubmissionInput(), unexpected: true },
      },
      {
        name: "an unknown change property",
        slug: "assistant-professor",
        input: {
          ...makeSubmissionInput(),
          changes: {
            ...makeSubmissionInput().changes,
            submittedBy: "someone-else",
          },
        },
      },
    ])("strictly rejects $name before reading the job", async ({
      slug,
      input,
    }) => {
      await expect(
        submitJobEditSuggestion(makePrincipal(), slug, input),
      ).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
      });

      expect(
        mocks.getPublishedJobSuggestionSubmissionSource,
      ).not.toHaveBeenCalled();
      expect(mocks.normalizePublicJobPatch).not.toHaveBeenCalled();
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("rejects a normalized proposal whose values already match the job", async () => {
      mocks.normalizePublicJobPatch.mockResolvedValue({
        patch: { university: "Example University" },
        publicChanges: {
          university: "Example University",
          region: "North America",
        },
        derivedFields: ["region"],
      });

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: { university: "Example U" },
          }),
        ),
      ).rejects.toMatchObject({
        status: 422,
        code: "suggestion_no_effect",
        message: "The proposed values already match this job.",
      });

      expect(mocks.normalizePublicJobPatch).toHaveBeenCalledWith({
        university: "Example U",
      });
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("returns an existing external-ID receipt without normalization, catalog lookup, or insertion", async () => {
      const principal = makePrincipal();
      const input = makeSubmissionInput({
        changes: { university: "Canonical U" },
        externalId: "agent-run-retry",
      });
      const existing = makeSuggestion({
        status: "accepted",
        proposedChanges: {
          university: "Canonical University",
          region: "Europe",
        },
        externalId: input.externalId,
        resolvedAt: "2026-07-28T11:00:00.000Z",
        requestHash: await createSuggestionRequestHash({
          jobId: makeJob().id,
          proposedChanges: input.changes as JobSuggestionChanges,
          rationale: input.rationale,
          evidence: input.evidence,
        }),
      });
      mocks.findJobEditSuggestionByExternalId.mockResolvedValue(existing);
      mocks.normalizePublicJobPatch.mockRejectedValue(
        new Error("Catalog normalization must not run for a retry"),
      );

      await expect(
        submitJobEditSuggestion(principal, existing.jobSlug, input),
      ).resolves.toEqual({
        id: existing.id,
        jobSlug: existing.jobSlug,
        status: "pending",
        submittedAt: existing.submittedAt,
        permalink: `https://isjobs.test/jobs/${existing.jobSlug}`,
      });
      expect(
        mocks.findJobEditSuggestionByExternalId,
      ).toHaveBeenCalledWith(principal, "agent-run-retry");
      expect(mocks.normalizePublicJobPatch).not.toHaveBeenCalled();
      expect(
        mocks.getPublishedJobSuggestionSubmissionSource,
      ).not.toHaveBeenCalled();
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("rejects an external-ID retry with a different payload", async () => {
      const originalInput = makeSubmissionInput({
        externalId: "agent-run-retry",
      });
      mocks.findJobEditSuggestionByExternalId.mockResolvedValue(
        makeSuggestion({
          externalId: originalInput.externalId,
          requestHash: await createSuggestionRequestHash({
            jobId: makeJob().id,
            proposedChanges: { positionName: "Associate Professor" },
            rationale: originalInput.rationale,
            evidence: originalInput.evidence,
          }),
        }),
      );

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          {
            ...originalInput,
            rationale: "A different rationale changes the request.",
          },
        ),
      ).rejects.toMatchObject({
        status: 409,
        code: "idempotency_conflict",
      });
      expect(
        mocks.getPublishedJobSuggestionSubmissionSource,
      ).not.toHaveBeenCalled();
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("rejects an external-ID retry submitted for a different slug", async () => {
      const input = makeSubmissionInput({
        externalId: "agent-run-retry",
      });
      mocks.findJobEditSuggestionByExternalId.mockResolvedValue(
        makeSuggestion({
          externalId: input.externalId,
          requestHash: await createSuggestionRequestHash({
            jobId: makeJob().id,
            proposedChanges: { positionName: "Associate Professor" },
            rationale: input.rationale,
            evidence: input.evidence,
          }),
        }),
      );

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "another-assistant-professor",
          input,
        ),
      ).rejects.toMatchObject({
        status: 409,
        code: "idempotency_conflict",
      });
      expect(
        mocks.getPublishedJobSuggestionSubmissionSource,
      ).not.toHaveBeenCalled();
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("rejects a region-only change for a canonically linked university", async () => {
      mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
        makeSubmissionSource({
          universityId: "550e8400-e29b-41d4-a716-446655440501",
        }),
      );
      mocks.normalizePublicJobPatch.mockResolvedValue({
        patch: { region: "Europe" },
        publicChanges: { region: "Europe" },
        derivedFields: [],
      });

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: { region: "Europe" },
          }),
        ),
      ).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
        message: "The linked university determines this job's region.",
      });

      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();
    });

    it("requires a resulting deadline when priority review is enabled", async () => {
      mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
        makeSubmissionSource({
          deadline: "",
          deadlineIsPriority: false,
        }),
      );
      mocks.normalizePublicJobPatch
        .mockResolvedValueOnce({
          patch: { deadlineIsPriority: true },
          publicChanges: { deadlineIsPriority: true },
          derivedFields: [],
        })
        .mockResolvedValueOnce({
          patch: {
            deadline: "2026-12-01",
            deadlineIsPriority: true,
          },
          publicChanges: {
            deadline: "2026-12-01",
            deadlineIsPriority: true,
          },
          derivedFields: [],
        });

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: { deadlineIsPriority: true },
          }),
        ),
      ).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
      });
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: {
              deadline: "2026-12-01",
              deadlineIsPriority: true,
            },
          }),
        ),
      ).resolves.toMatchObject({ status: "pending" });
      expect(mocks.insertJobEditSuggestion).toHaveBeenCalledWith(
        expect.objectContaining({
          proposedChanges: {
            deadline: "2026-12-01",
            deadlineIsPriority: true,
          },
        }),
      );
    });

    it("requires priority review to be disabled when clearing its deadline", async () => {
      mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
        makeSubmissionSource({
          deadline: "2026-10-15",
          deadlineIsPriority: true,
        }),
      );
      mocks.normalizePublicJobPatch
        .mockResolvedValueOnce({
          patch: { deadline: "" },
          publicChanges: { deadline: "" },
          derivedFields: [],
        })
        .mockResolvedValueOnce({
          patch: {
            deadline: "",
            deadlineIsPriority: false,
          },
          publicChanges: {
            deadline: "",
            deadlineIsPriority: false,
          },
          derivedFields: [],
        });

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: { deadline: "" },
          }),
        ),
      ).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
      });
      expect(mocks.insertJobEditSuggestion).not.toHaveBeenCalled();

      await expect(
        submitJobEditSuggestion(
          makePrincipal(),
          "assistant-professor",
          makeSubmissionInput({
            changes: {
              deadline: "",
              deadlineIsPriority: false,
            },
          }),
        ),
      ).resolves.toMatchObject({ status: "pending" });
      expect(mocks.insertJobEditSuggestion).toHaveBeenCalledWith(
        expect.objectContaining({
          proposedChanges: {
            deadline: "",
            deadlineIsPriority: false,
          },
        }),
      );
    });

    it("captures dependency guards, derived fields, hashes, and returns only a safe receipt", async () => {
      const principal = makePrincipal();
      const job = makeJob({
        deadline: "2026-10-15",
        deadlineIsPriority: true,
        universityId: "550e8400-e29b-41d4-a716-446655440500",
      });
      const requestedChanges = {
        university: "Canonical U",
        deadline: "2026-12-01",
        seasonSlug: "2027",
      } as const;
      const input = makeSubmissionInput({
        changes: requestedChanges,
        confidence: 0.91,
        externalId: "agent-run-42",
      });
      const proposedChanges = {
        university: "Canonical University",
        region: "Europe",
        deadline: "2026-12-01",
        seasonSlug: "2027",
      } as const;
      mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
        makeSubmissionSource(job),
      );
      mocks.normalizePublicJobPatch.mockResolvedValue({
        patch: {
          university: "Canonical University",
          universityId: "550e8400-e29b-41d4-a716-446655440501",
          region: "Europe",
          deadline: "2026-12-01",
          seasonId: "550e8400-e29b-41d4-a716-446655440405",
        },
        publicChanges: proposedChanges,
        derivedFields: ["region", "positionName"],
      });
      mocks.insertJobEditSuggestion.mockResolvedValue(
        makeSuggestion({
          sourceKind: "oauth_access",
          sourceLabel: "Private agent name",
          submittedByUserId: principal.user.id,
          submittedByTokenId: principal.tokenId,
          contentHash: "private-content-hash",
          requestHash: "private-request-hash",
        }),
      );
      const expectedContentHash = await createSuggestionContentHash({
        jobId: job.id,
        proposedChanges,
      });
      const expectedRequestHash = await createSuggestionRequestHash({
        jobId: job.id,
        proposedChanges: requestedChanges,
        rationale: input.rationale,
        evidence: input.evidence,
        confidence: input.confidence,
      });
      const normalizedRequestHash = await createSuggestionRequestHash({
        jobId: job.id,
        proposedChanges,
        rationale: input.rationale,
        evidence: input.evidence,
        confidence: input.confidence,
      });

      const receipt = await submitJobEditSuggestion(
        principal,
        job.slug,
        input,
      );

      expect(mocks.insertJobEditSuggestion).toHaveBeenCalledWith({
        principal,
        jobId: job.id,
        jobSlug: job.slug,
        proposedChanges,
        baseValues: {
          university: "Example University",
          deadline: "2026-10-15",
          deadlineIsPriority: true,
          region: "North America",
          seasonSlug: "2026",
        },
        derivedFields: ["region"],
        rationale: input.rationale,
        evidence: input.evidence,
        confidence: 0.91,
        externalId: "agent-run-42",
        baseJobUpdatedAt: job.updatedAt,
        baseUniversityId:
          "550e8400-e29b-41d4-a716-446655440500",
        baseSeasonId: "550e8400-e29b-41d4-a716-446655440404",
        proposedUniversityId:
          "550e8400-e29b-41d4-a716-446655440501",
        proposedSeasonId: "550e8400-e29b-41d4-a716-446655440405",
        contentHash: expectedContentHash,
        requestHash: expectedRequestHash,
      });
      expect(expectedRequestHash).not.toBe(normalizedRequestHash);
      expect(receipt).toEqual({
        id: suggestionId,
        jobSlug: job.slug,
        status: "pending",
        submittedAt: "2026-07-28T10:00:00.000Z",
        permalink: `https://isjobs.test/jobs/${job.slug}`,
      });
      expect(Object.keys(receipt)).toEqual([
        "id",
        "jobSlug",
        "status",
        "submittedAt",
        "permalink",
      ]);
    });

    it("hashes normalized no-op fields for retries but excludes them from the inserted proposal", async () => {
      const job = makeJob();
      const input = makeSubmissionInput({
        changes: {
          positionName: "Associate Professor",
          region: "North America",
        },
        externalId: "agent-run-with-no-op",
      });
      const normalizedChanges = {
        positionName: "Associate Professor",
        region: "North America",
      } as const;
      const proposedChanges = {
        positionName: "Associate Professor",
      } as const;
      mocks.getPublishedJobSuggestionSubmissionSource.mockResolvedValue(
        makeSubmissionSource(job),
      );
      mocks.normalizePublicJobPatch.mockResolvedValue({
        patch: normalizedChanges,
        publicChanges: normalizedChanges,
        derivedFields: [],
      });
      const expectedContentHash = await createSuggestionContentHash({
        jobId: job.id,
        proposedChanges,
      });
      const expectedRequestHash = await createSuggestionRequestHash({
        jobId: job.id,
        proposedChanges: normalizedChanges,
        rationale: input.rationale,
        evidence: input.evidence,
      });

      await submitJobEditSuggestion(makePrincipal(), job.slug, input);

      expect(mocks.insertJobEditSuggestion).toHaveBeenCalledWith(
        expect.objectContaining({
          proposedChanges,
          baseValues: {
            positionName: "Assistant Professor",
          },
          contentHash: expectedContentHash,
          requestHash: expectedRequestHash,
        }),
      );
      expect(expectedRequestHash).not.toBe(expectedContentHash);
    });

    it.each([
      ["credential_inactive", 401, "invalid_token"],
      ["not_found", 404, "not_found"],
      ["duplicate_suggestion", 409, "duplicate_suggestion"],
      ["idempotency_conflict", 409, "idempotency_conflict"],
      ["rate_limited", 429, "rate_limited"],
    ])(
      "maps the %s database failure to a stable API error",
      async (databaseCode, status, apiCode) => {
        mocks.insertJobEditSuggestion.mockRejectedValue(
          new JobSuggestionDatabaseError(
            databaseCode as ConstructorParameters<
              typeof JobSuggestionDatabaseError
            >[0],
            `Database rejected ${databaseCode}`,
          ),
        );

        await expect(
          submitJobEditSuggestion(
            makePrincipal(),
            "assistant-professor",
            makeSubmissionInput(),
          ),
        ).rejects.toMatchObject({
          status,
          code: apiCode,
        });
      },
    );
  });

  describe("moderator review presentation", () => {
    it("adds job context to each item in the aggregate suggestion queue", async () => {
      const actor = makeActor();
      const suggestion = makeSuggestion();
      mocks.listPendingJobEditSuggestionQueueSources.mockResolvedValue([
        {
          suggestion,
          currentValues: {
            positionName: "Assistant Professor",
            university: "Example University",
            region: "North America",
            seasonSlug: "2026",
          },
          currentUniversityId: null,
          currentSeasonId:
            "550e8400-e29b-41d4-a716-446655440404",
          destinationAuthorized: true,
          universityTargetValid: true,
          seasonTargetValid: true,
        },
      ]);

      const [item] =
        await listPendingJobEditSuggestionQueueForModerator(actor, {
          limit: 26,
          offset: 25,
        });

      expect(
        mocks.listPendingJobEditSuggestionQueueSources,
      ).toHaveBeenCalledWith(actor, { limit: 26, offset: 25 });
      expect(item).toMatchObject({
        job: {
          id: suggestion.jobId,
          slug: suggestion.jobSlug,
          positionName: "Assistant Professor",
          university: "Example University",
          seasonSlug: "2026",
        },
        suggestion: {
          id: suggestion.id,
          fields: [
            {
              field: "positionName",
              state: "ready",
            },
          ],
        },
      });
    });

    it("classifies ready, current, dependency-guard conflict, and unauthorized destination states", async () => {
      const suggestion = makeSuggestion({
        proposedChanges: {
          positionName: "Associate Professor",
          university: "Canonical University",
          deadline: "2026-11-01",
          seasonSlug: "2027",
        },
        baseValues: {
          positionName: "Assistant Professor",
          university: "Example University",
          region: "North America",
          deadline: "2026-10-15",
          deadlineIsPriority: false,
          seasonSlug: "2026",
        },
        derivedFields: [],
        confidence: 0.75,
      });
      mocks.listPendingJobEditSuggestionReviewSources.mockResolvedValue([
        {
          suggestion,
          currentValues: {
            positionName: "Assistant Professor",
            university: "Example University",
            region: "Europe",
            deadline: "2026-11-01",
            deadlineIsPriority: false,
            seasonSlug: "2026",
          },
          currentUniversityId: null,
          currentSeasonId:
            "550e8400-e29b-41d4-a716-446655440404",
          destinationAuthorized: false,
          universityTargetValid: true,
          seasonTargetValid: true,
        },
      ]);

      const [reviewable] = await listPendingJobEditSuggestionsForModerator(
        makeActor(),
        suggestion.jobId,
      );
      const states = Object.fromEntries(
        reviewable.fields.map((field) => [field.field, field.state]),
      );

      expect(states).toEqual({
        positionName: "ready",
        university: "conflict",
        deadline: "already_current",
        seasonSlug: "invalid",
      });
      expect(reviewable).toMatchObject({
        id: suggestionId,
        sourceKind: "personal_token",
        sourceLabel: "Research agent",
        confidence: 0.75,
        fields: [
          {
            field: "positionName",
            label: "Position",
            baseValue: "Assistant Professor",
            currentValue: "Assistant Professor",
            proposedValue: "Associate Professor",
            state: "ready",
            derived: false,
          },
          {
            field: "university",
            dependencyGroup: "university",
            state: "conflict",
          },
          {
            field: "deadline",
            dependencyGroup: "deadline",
            state: "already_current",
          },
          {
            field: "seasonSlug",
            dependencyGroup: "season",
            state: "invalid",
          },
        ],
      });
    });

    it("marks ready university and season proposals conflicted when their base relationships drift", async () => {
      const suggestion = makeSuggestion({
        proposedChanges: {
          university: "Canonical University",
          seasonSlug: "2027",
        },
        baseValues: {
          university: "Example University",
          region: "North America",
          seasonSlug: "2026",
        },
        baseUniversityId:
          "550e8400-e29b-41d4-a716-446655440510",
        baseSeasonId: "550e8400-e29b-41d4-a716-446655440511",
        proposedUniversityId:
          "550e8400-e29b-41d4-a716-446655440512",
        proposedSeasonId: "550e8400-e29b-41d4-a716-446655440513",
      });
      mocks.listPendingJobEditSuggestionReviewSources.mockResolvedValue([
        {
          suggestion,
          currentValues: {
            university: "Example University",
            region: "North America",
            seasonSlug: "2026",
          },
          currentUniversityId:
            "550e8400-e29b-41d4-a716-446655440514",
          currentSeasonId:
            "550e8400-e29b-41d4-a716-446655440515",
          destinationAuthorized: true,
          universityTargetValid: true,
          seasonTargetValid: true,
        },
      ]);

      const [reviewable] = await listPendingJobEditSuggestionsForModerator(
        makeActor(),
        suggestion.jobId,
      );

      expect(
        Object.fromEntries(
          reviewable.fields.map((field) => [field.field, field.state]),
        ),
      ).toEqual({
        university: "conflict",
        seasonSlug: "conflict",
      });
    });

    it("marks university and season proposals invalid when their catalog targets drift", async () => {
      const suggestion = makeSuggestion({
        proposedChanges: {
          university: "Canonical University",
          seasonSlug: "2027",
        },
        baseValues: {
          university: "Example University",
          region: "North America",
          seasonSlug: "2026",
        },
        baseUniversityId:
          "550e8400-e29b-41d4-a716-446655440510",
        baseSeasonId: "550e8400-e29b-41d4-a716-446655440511",
        proposedUniversityId:
          "550e8400-e29b-41d4-a716-446655440512",
        proposedSeasonId: "550e8400-e29b-41d4-a716-446655440513",
      });
      mocks.listPendingJobEditSuggestionReviewSources.mockResolvedValue([
        {
          suggestion,
          currentValues: {
            university: "Example University",
            region: "North America",
            seasonSlug: "2026",
          },
          currentUniversityId: suggestion.baseUniversityId,
          currentSeasonId: suggestion.baseSeasonId,
          destinationAuthorized: true,
          universityTargetValid: false,
          seasonTargetValid: false,
        },
      ]);

      const [reviewable] = await listPendingJobEditSuggestionsForModerator(
        makeActor(),
        suggestion.jobId,
      );

      expect(
        Object.fromEntries(
          reviewable.fields.map((field) => [field.field, field.state]),
        ),
      ).toEqual({
        university: "invalid",
        seasonSlug: "invalid",
      });
    });

    it("marks every field in a schema-invalid stored proposal invalid", async () => {
      const suggestion = makeSuggestion({
        proposedChanges: { type: [] },
        baseValues: { type: ["Assistant Professor"] },
      });
      mocks.listPendingJobEditSuggestionReviewSources.mockResolvedValue([
        {
          suggestion,
          currentValues: { type: ["Assistant Professor"] },
          currentUniversityId: suggestion.baseUniversityId,
          currentSeasonId: suggestion.baseSeasonId,
          destinationAuthorized: true,
          universityTargetValid: true,
          seasonTargetValid: true,
        },
      ]);

      const [reviewable] = await listPendingJobEditSuggestionsForModerator(
        makeActor(),
        suggestion.jobId,
      );

      expect(reviewable.fields).toEqual([
        expect.objectContaining({
          field: "type",
          proposedValue: [],
          state: "invalid",
        }),
      ]);
    });
  });

  describe("review decisions", () => {
    it("strictly validates a decision before calling the database", async () => {
      await expect(
        reviewJobEditSuggestion(makeActor(), {
          suggestionId,
          decision: "accept",
          fields: ["positionName", "positionName"],
        }),
      ).rejects.toMatchObject({
        status: 422,
        code: "validation_error",
      });

      expect(
        mocks.reviewJobEditSuggestionInDatabase,
      ).not.toHaveBeenCalled();
    });

    it("returns the database review result unchanged", async () => {
      const actor = makeActor();
      const result = makeReviewResult();
      mocks.reviewJobEditSuggestionInDatabase.mockResolvedValue({
        ...result, waybackSourceUrl: "https://careers.example.edu/job/123",
      });
      const input = {
        suggestionId,
        decision: "accept" as const,
        fields: ["positionName" as const],
      };

      await expect(
        reviewJobEditSuggestion(actor, input),
      ).resolves.toEqual(result);
      expect(scheduleJobSnapshot).toHaveBeenCalledExactlyOnceWith("https://careers.example.edu/job/123");
      expect(mocks.reviewJobEditSuggestionInDatabase).toHaveBeenCalledWith(
        actor,
        input,
      );
    });

    it.each([
      ["not_found", 404],
      ["forbidden", 403],
      ["destination_forbidden", 403],
      ["validation_error", 422],
      ["duplicate_job", 409],
      ["suggestion_already_resolved", 409],
      ["suggestion_conflict", 409],
      ["suggestion_unavailable", 409],
    ])(
      "maps the %s database review failure to status %i",
      async (code, status) => {
        mocks.reviewJobEditSuggestionInDatabase.mockRejectedValue(
          new JobSuggestionDatabaseError(
            code as ConstructorParameters<
              typeof JobSuggestionDatabaseError
            >[0],
            `Review rejected ${code}`,
          ),
        );

        await expect(
          reviewJobEditSuggestion(makeActor(), {
            suggestionId,
            decision: "accept",
            fields: ["positionName"],
          }),
        ).rejects.toMatchObject({
          status,
          code: code === "not_found" ? "not_found" : code,
        });
      },
    );
  });
});

function makeSubmissionInput(
  overrides: Partial<{
    changes: Record<string, unknown>;
    rationale: string;
    evidence: Array<{ url: string; title: string; quote: string }>;
    confidence: number;
    externalId: string;
  }> = {},
) {
  return {
    changes: { positionName: "Associate Professor" },
    rationale: "The university posting uses the updated title.",
    evidence: [
      {
        url: "https://example.edu/jobs/assistant-professor",
        title: "Official university posting",
        quote: "The position title has changed.",
      },
    ],
    ...overrides,
  };
}

function makePrincipal(): ApiPrincipal {
  return {
    user: makeActor("member"),
    scopes: ["jobs:suggest"],
    tokenId: "550e8400-e29b-41d4-a716-446655440401",
    tokenKind: "personal",
    oauthClientId: null,
  };
}

function makeActor(role: PublicUser["role"] = "moderator"): PublicUser {
  return {
    id: "550e8400-e29b-41d4-a716-446655440402",
    name: "Moderator",
    role,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeJob(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: "550e8400-e29b-41d4-a716-446655440403",
    slug: "assistant-professor",
    positionName: "Assistant Professor",
    university: "Example University",
    universityId: null,
    schoolDepartment: "Information Systems",
    url: "https://example.edu/jobs/assistant-professor",
    applicationUrl: "https://apply.example.edu/assistant-professor",
    canonicalUrl: "https://example.edu/jobs/assistant-professor",
    type: ["Assistant Professor"],
    tenureTrack: "tenure_track",
    deadline: "2026-10-01",
    deadlineIsPriority: false,
    postedOn: "2026-07-01",
    region: "North America",
    status: "published",
    source: "community",
    seasonId: "550e8400-e29b-41d4-a716-446655440404",
    seasonSlug: "2026",
    seasonName: "2026 Job Market",
    submittedBy: null,
    submitterAnonymous: true,
    approvedBy: "550e8400-e29b-41d4-a716-446655440402",
    approvedAt: "2026-07-01T00:00:00.000Z",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-20T12:00:00.000Z",
    ...overrides,
  };
}

function makeSubmissionSource(overrides: Partial<JobRecord> = {}) {
  const job = makeJob(overrides);
  return {
    id: job.id,
    slug: job.slug,
    updatedAt: job.updatedAt,
    universityId: job.universityId,
    seasonId: job.seasonId,
    currentValues: {
      positionName: job.positionName,
      university: job.university,
      schoolDepartment: job.schoolDepartment,
      url: job.url,
      applicationUrl: job.applicationUrl,
      type: job.type,
      tenureTrack: job.tenureTrack,
      deadline: job.deadline,
      deadlineIsPriority: job.deadlineIsPriority,
      postedOn: job.postedOn,
      region: job.region,
      seasonSlug: job.seasonSlug,
    },
  };
}

function makeSuggestion(
  overrides: Partial<JobEditSuggestionRecord> = {},
): JobEditSuggestionRecord {
  return {
    id: suggestionId,
    jobId: "550e8400-e29b-41d4-a716-446655440403",
    jobSlug: "assistant-professor",
    status: "pending",
    proposedChanges: { positionName: "Associate Professor" },
    baseValues: { positionName: "Assistant Professor" },
    derivedFields: [],
    appliedChanges: {},
    declinedFields: [],
    rationale: "The university posting uses the updated title.",
    evidence: [
      {
        url: "https://example.edu/jobs/assistant-professor",
        title: "Official university posting",
        quote: "The position title has changed.",
      },
    ],
    confidence: null,
    baseJobUpdatedAt: "2026-07-20T12:00:00.000Z",
    baseUniversityId: null,
    baseSeasonId: "550e8400-e29b-41d4-a716-446655440404",
    proposedUniversityId: null,
    proposedSeasonId: null,
    contentHash: "content-hash",
    requestHash: "request-hash",
    externalId: null,
    submittedByUserId: "550e8400-e29b-41d4-a716-446655440402",
    submittedByTokenId: "550e8400-e29b-41d4-a716-446655440401",
    sourceKind: "personal_token",
    sourceLabel: "Research agent",
    sourceOAuthClientId: null,
    reviewReason: null,
    reviewNote: "",
    reviewedBy: null,
    reviewerName: null,
    reviewedAt: null,
    resolvedAt: null,
    submittedAt: "2026-07-28T10:00:00.000Z",
    updatedAt: "2026-07-28T10:00:00.000Z",
    ...overrides,
  };
}

function makeReviewResult(): JobEditSuggestionReviewResult {
  return {
    suggestionId,
    status: "accepted",
    changedJob: true,
    slug: "assistant-professor",
    previousSeasonSlug: "2026",
    nextSeasonSlug: "2026",
    appliedFields: ["positionName"],
    declinedFields: [],
  };
}

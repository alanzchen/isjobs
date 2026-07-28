import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  reviewJobEditSuggestionAction,
} from "@/app/actions/job-suggestions";
import { ApiError } from "@/lib/api-errors";
import { requireModerator } from "@/lib/auth";
import { initialJobSuggestionReviewActionState } from "@/lib/job-suggestions";
import { invalidatePublicJobViews } from "@/lib/public-job-invalidation";
import { reviewJobEditSuggestion } from "@/lib/services/job-suggestions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireModerator: vi.fn() }));
vi.mock("@/lib/public-job-invalidation", () => ({
  invalidatePublicJobViews: vi.fn(),
}));
vi.mock("@/lib/services/job-suggestions", () => ({
  reviewJobEditSuggestion: vi.fn(),
}));

const moderator = {
  id: "550e8400-e29b-41d4-a716-446655440010",
  name: "Example Moderator",
  role: "moderator" as const,
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};

describe("reviewJobEditSuggestionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireModerator).mockResolvedValue(moderator);
  });

  it("parses selected fields and invalidates public views after an accepted edit", async () => {
    vi.mocked(reviewJobEditSuggestion).mockResolvedValue({
      suggestionId: "550e8400-e29b-41d4-a716-446655440020",
      status: "accepted",
      changedJob: true,
      slug: "assistant-professor-example-university",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2027",
      appliedFields: ["deadline", "deadlineIsPriority"],
      declinedFields: [],
    });

    const result = await reviewJobEditSuggestionAction(
      initialJobSuggestionReviewActionState,
      formData({
        suggestionId: "550e8400-e29b-41d4-a716-446655440020",
        decision: "accept",
        fields: ["deadline", "deadlineIsPriority"],
      }),
    );

    expect(reviewJobEditSuggestion).toHaveBeenCalledWith(moderator, {
      suggestionId: "550e8400-e29b-41d4-a716-446655440020",
      decision: "accept",
      fields: ["deadline", "deadlineIsPriority"],
    });
    expect(invalidatePublicJobViews).toHaveBeenCalledWith({
      slug: "assistant-professor-example-university",
      seasonSlugs: ["2026", "2027"],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/moderation/jobs");
    expect(revalidatePath).toHaveBeenCalledWith(
      "/moderation/jobs/suggestions",
    );
    expect(result).toMatchObject({
      status: "success",
      resolution: "accepted",
      message: "Applied 2 suggested changes.",
      appliedFields: ["deadline", "deadlineIsPriority"],
    });
  });

  it("records a decline without invalidating public job caches", async () => {
    vi.mocked(reviewJobEditSuggestion).mockResolvedValue({
      suggestionId: "550e8400-e29b-41d4-a716-446655440020",
      status: "declined",
      changedJob: false,
      slug: "assistant-professor-example-university",
      previousSeasonSlug: "2026",
      nextSeasonSlug: "2026",
      appliedFields: [],
      declinedFields: ["region"],
    });

    const result = await reviewJobEditSuggestionAction(
      initialJobSuggestionReviewActionState,
      formData({
        suggestionId: "550e8400-e29b-41d4-a716-446655440020",
        decision: "decline",
        reason: "incorrect",
        note: "The department page confirms the existing region.",
      }),
    );

    expect(reviewJobEditSuggestion).toHaveBeenCalledWith(moderator, {
      suggestionId: "550e8400-e29b-41d4-a716-446655440020",
      decision: "decline",
      reason: "incorrect",
      note: "The department page confirms the existing region.",
    });
    expect(invalidatePublicJobViews).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/moderation/jobs");
    expect(revalidatePath).toHaveBeenCalledWith(
      "/moderation/jobs/suggestions",
    );
    expect(result).toMatchObject({
      status: "success",
      resolution: "declined",
      message: "Suggestion declined.",
    });
  });

  it("returns recoverable conflict and permission states", async () => {
    vi.mocked(reviewJobEditSuggestion).mockRejectedValueOnce(
      new ApiError(
        409,
        "suggestion_conflict",
        "A related field changed.",
      ),
    );
    const conflict = await reviewJobEditSuggestionAction(
      initialJobSuggestionReviewActionState,
      formData({
        suggestionId: "550e8400-e29b-41d4-a716-446655440020",
        decision: "accept",
        fields: ["region"],
      }),
    );

    vi.mocked(requireModerator).mockRejectedValueOnce(
      new Error("You do not have permission to moderate jobs"),
    );
    const permission = await reviewJobEditSuggestionAction(
      initialJobSuggestionReviewActionState,
      formData({
        suggestionId: "550e8400-e29b-41d4-a716-446655440020",
        decision: "decline",
        reason: "outdated",
      }),
    );

    expect(conflict).toMatchObject({
      status: "error",
      code: "conflict",
    });
    expect(permission).toMatchObject({
      status: "error",
      code: "permission",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides unexpected failures behind a correlation ID", async () => {
    vi.mocked(reviewJobEditSuggestion).mockRejectedValue(
      new Error("private database detail"),
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    const result = await reviewJobEditSuggestionAction(
      initialJobSuggestionReviewActionState,
      formData({
        suggestionId: "550e8400-e29b-41d4-a716-446655440020",
        decision: "accept",
        fields: ["region"],
      }),
    );

    expect(result.message).toMatch(
      /^Unable to resolve this suggestion\. Reference: [0-9a-f-]+$/,
    );
    expect(result.message).not.toContain("database");
    expect(result).toMatchObject({
      status: "error",
      suggestionId: "550e8400-e29b-41d4-a716-446655440020",
      correlationId: expect.any(String),
    });
    expect(consoleError).toHaveBeenCalledWith(
      "Unexpected job suggestion review failure",
      {
        correlationId: result.status === "error"
          ? result.correlationId
          : undefined,
        errorName: "Error",
      },
    );
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      "private database detail",
    );
    consoleError.mockRestore();
  });
});

function formData(
  values: Record<string, string | string[]>,
): FormData {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      result.append(key, item);
    }
  }
  return result;
}

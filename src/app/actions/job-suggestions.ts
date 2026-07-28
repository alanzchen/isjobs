"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { ApiError } from "@/lib/api-errors";
import { requireModerator } from "@/lib/auth";
import type { JobEditSuggestionReviewResult } from "@/lib/db/types";
import type {
  JobSuggestionReviewActionState,
} from "@/lib/job-suggestions";
import { invalidatePublicJobViews } from "@/lib/public-job-invalidation";
import { reviewJobEditSuggestion } from "@/lib/services/job-suggestions";

export const initialJobSuggestionReviewActionState: JobSuggestionReviewActionState = {
  status: "idle",
  message: "",
};

export async function reviewJobEditSuggestionAction(
  _previousState: JobSuggestionReviewActionState,
  formData: FormData,
): Promise<JobSuggestionReviewActionState> {
  const suggestionId = String(formData.get("suggestionId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const input =
    decision === "accept"
      ? {
          suggestionId,
          decision,
          fields: formData.getAll("fields").map(String),
        }
      : {
          suggestionId,
          decision,
          reason: String(formData.get("reason") ?? ""),
          note: String(formData.get("note") ?? ""),
        };

  try {
    const actor = await requireModerator();
    const result = await reviewJobEditSuggestion(actor, input);
    if (result.changedJob) {
      await invalidatePublicJobViews({
        slug: result.slug,
        seasonSlugs: [
          result.previousSeasonSlug,
          result.nextSeasonSlug,
        ],
      });
    }
    revalidatePath("/moderation/jobs");
    return successState(result);
  } catch (error) {
    const recoverable = recoverableErrorState(error, suggestionId);
    if (recoverable) {
      return recoverable;
    }

    const correlationId = randomUUID();
    console.error("Unexpected job suggestion review failure", {
      correlationId,
      errorName: error instanceof Error ? error.name : typeof error,
    });
    return {
      status: "error",
      message: `Unable to resolve this suggestion. Reference: ${correlationId}`,
      suggestionId: suggestionId || undefined,
      correlationId,
    };
  }
}

function successState(
  result: JobEditSuggestionReviewResult,
): JobSuggestionReviewActionState {
  const appliedCount = result.appliedFields.length;
  const declinedCount = result.declinedFields.length;
  const message =
    result.status === "accepted"
      ? `Applied ${appliedCount} suggested ${
          appliedCount === 1 ? "change" : "changes"
        }.`
      : result.status === "partially_accepted"
        ? `Applied ${appliedCount} ${
            appliedCount === 1 ? "change" : "changes"
          }; ${declinedCount} ${
            declinedCount === 1 ? "was" : "were"
          } not applied.`
        : result.status === "declined"
          ? "Suggestion declined."
          : "Suggestion superseded because the job no longer needs these changes.";

  return {
    status: "success",
    message,
    suggestionId: result.suggestionId,
    resolution: result.status,
    appliedFields: result.appliedFields,
    declinedFields: result.declinedFields,
  };
}

function recoverableErrorState(
  error: unknown,
  suggestionId: string,
): JobSuggestionReviewActionState | undefined {
  if (
    error instanceof Error
    && error.message === "You do not have permission to moderate jobs"
  ) {
    return {
      status: "error",
      code: "permission",
      message: "You no longer have permission to review this job.",
      suggestionId: suggestionId || undefined,
    };
  }
  if (!(error instanceof ApiError)) {
    return undefined;
  }

  if (
    error.status === 403
    || error.code === "forbidden"
    || error.code === "destination_forbidden"
  ) {
    return {
      status: "error",
      code: "permission",
      message: "You no longer have permission to review this job.",
      suggestionId: suggestionId || undefined,
    };
  }
  if (
    error.status === 404
    || error.code === "suggestion_already_resolved"
    || error.code === "suggestion_unavailable"
  ) {
    return {
      status: "error",
      code: "already_resolved",
      message: "This suggestion is no longer pending. Refresh to see the latest state.",
      suggestionId: suggestionId || undefined,
    };
  }
  if (error.code === "suggestion_conflict") {
    return {
      status: "error",
      code: "conflict",
      message:
        "The job changed while you were reviewing this suggestion. Review the updated values before trying again.",
      suggestionId: suggestionId || undefined,
    };
  }
  if (error.status === 409 || error.status === 422) {
    return {
      status: "error",
      code: "invalid",
      message:
        error.code === "duplicate_job"
          ? "Applying these changes would duplicate another job."
          : "Check the selected fields and try again.",
      suggestionId: suggestionId || undefined,
    };
  }
  return undefined;
}

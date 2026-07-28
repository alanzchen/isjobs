import { JobEditSuggestionsPanel } from "@/components/job-edit-suggestions-panel";
import { getCurrentUser } from "@/lib/auth";
import { listPendingJobEditSuggestionsForModerator } from "@/lib/services/job-suggestions";

export async function PersonalizedJobEditSuggestions({
  jobId,
  jobSlug,
}: {
  jobId: string;
  jobSlug: string;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return null;
  }

  const suggestions = await listPendingJobEditSuggestionsForModerator(currentUser, jobId);
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <JobEditSuggestionsPanel
      jobId={jobId}
      jobSlug={jobSlug}
      editHref={`/moderation/jobs/${jobId}/edit`}
      initialSuggestions={suggestions}
    />
  );
}

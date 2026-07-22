"use client";

import Link from "next/link";
import { CheckCircle2, ListPlus, LoaderCircle } from "lucide-react";
import { useActionState } from "react";

import {
  trackPublicJobFromListingAction,
  type TrackPublicJobFromListingResult,
} from "@/app/actions/applications";
import {
  JobActionTooltip,
  jobActionControlClassName,
} from "@/components/job-action-tooltip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

async function submitTrackedJob(
  _previousState: TrackPublicJobFromListingResult | undefined,
  formData: FormData,
) {
  return trackPublicJobFromListingAction(formData);
}

export function JobTableTrackerSubmitAction({
  connected,
  jobId,
  listingPath,
}: {
  connected: boolean;
  jobId: string;
  listingPath: string;
}) {
  const [trackedApplication, formAction, pending] = useActionState(
    submitTrackedJob,
    undefined,
  );
  const tooltipId = `job-${jobId}-tracker-action-tooltip`;
  const controlClassName = cn(
    jobActionControlClassName,
    connected && "-ml-px rounded-l-none",
  );

  if (trackedApplication) {
    return (
      <div className="group/action relative inline-flex">
        <Button
          asChild
          variant="secondary"
          size="sm"
          className={cn(controlClassName, "border border-input")}
        >
          <Link
            href={`/dashboard/tracker/${trackedApplication.applicationId}?season=${encodeURIComponent(trackedApplication.seasonSlug)}`}
            aria-label="Added"
            aria-describedby={tooltipId}
          >
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          </Link>
        </Button>
        <JobActionTooltip id={tooltipId} label="Open tracker" align="right" />
      </div>
    );
  }

  return (
    <div className="group/action relative inline-flex">
      <form action={formAction} className="inline-flex">
        <input type="hidden" name="jobId" value={jobId} />
        <input type="hidden" name="listingPath" value={listingPath} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className={controlClassName}
          aria-label={pending ? "Adding to tracker" : "Track"}
          aria-describedby={tooltipId}
          aria-busy={pending}
          aria-disabled={pending}
          disabled={pending}
        >
          {pending ? (
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <ListPlus aria-hidden="true" className="h-4 w-4" />
          )}
        </Button>
      </form>
      <JobActionTooltip
        id={tooltipId}
        label={pending ? "Adding to tracker" : "Add to tracker"}
        align="right"
      />
    </div>
  );
}

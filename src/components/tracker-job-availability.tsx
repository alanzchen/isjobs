import { CircleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { JobStatus } from "@/lib/domain-values";
import { cn } from "@/lib/utils";

type JobAvailabilityCopy = {
  detail: string;
  label: string;
};

export function TrackerJobAvailability({
  className,
  presentation = "badge",
  status,
}: {
  className?: string;
  presentation?: "badge" | "notice";
  status?: JobStatus;
}) {
  const copy = getJobAvailabilityCopy(status);
  if (!copy) return null;

  if (presentation === "badge") {
    return (
      <Badge variant="warning" className={className}>
        {copy.label}
      </Badge>
    );
  }

  return (
    <div
      role="note"
      aria-label={copy.label}
      className={cn(
        "flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100",
        className,
      )}
    >
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="text-sm font-medium">{copy.label}</p>
        <p className="mt-0.5 text-sm leading-5">{copy.detail}</p>
      </div>
    </div>
  );
}

function getJobAvailabilityCopy(status?: JobStatus): JobAvailabilityCopy | null {
  switch (status) {
    case "archived":
      return {
        label: "Listing unpublished",
        detail:
          "This job post is no longer public. Your private application status, notes, and timeline are unchanged.",
      };
    case "pending":
      return {
        label: "Listing awaiting publication",
        detail:
          "This job post is not public yet. Your private application status, notes, and timeline are unchanged.",
      };
    case "rejected":
      return {
        label: "Listing unavailable",
        detail:
          "This job post is not publicly available. Your private application status, notes, and timeline are unchanged.",
      };
    default:
      return null;
  }
}

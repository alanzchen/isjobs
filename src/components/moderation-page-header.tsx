import Link from "next/link";

import {
  ModerationAttentionBadge,
  moderationAttentionLabel,
} from "@/components/moderation-attention-badge";
import type { ModerationAttentionCounts } from "@/lib/db/queries";
import { cn } from "@/lib/utils";

const moderationViews = [
  { id: "jobs", href: "/moderation/jobs", label: "Jobs" },
  {
    id: "suggestions",
    href: "/moderation/jobs/suggestions",
    label: "AI suggestions",
  },
] as const;

export type ModerationView = (typeof moderationViews)[number]["id"];

export function ModerationPageHeader({
  activeView,
  attentionCounts,
}: {
  activeView: ModerationView;
  attentionCounts: ModerationAttentionCounts;
}) {
  return (
    <div className="mb-5 border-b">
      <h1 className="text-2xl font-semibold sm:text-3xl">Job moderation</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Approve pending submissions, review AI suggestions, archive stale openings, and keep
        the public database clean.
      </p>
      <nav aria-label="Job moderation views" className="mt-4 flex gap-5">
        {moderationViews.map((view) => {
          const active = activeView === view.id;
          const count =
            view.id === "jobs"
              ? attentionCounts.pendingJobs
              : attentionCounts.pendingSuggestions;
          return (
            <Link
              key={view.id}
              href={view.href}
              aria-label={moderationAttentionLabel(view.label, count)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex items-center gap-2 border-b-2 px-0.5 pb-3 text-sm font-medium transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
              )}
            >
              {view.label}
              <ModerationAttentionBadge count={count} />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

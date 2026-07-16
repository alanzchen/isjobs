"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  approveJobAction,
  archiveJobAction,
  reopenJobAction,
  rejectJobAction,
  republishJobAction,
} from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import {
  initialModerationActionState,
  type ModerationActionState,
} from "@/lib/action-states";
import { cn } from "@/lib/utils";

type ModerationAction = "approve" | "archive" | "reject" | "reopen" | "republish";

const actionFunctions = {
  approve: approveJobAction,
  archive: archiveJobAction,
  reopen: reopenJobAction,
  reject: rejectJobAction,
  republish: republishJobAction,
};

const actionLabels = {
  approve: "Approve",
  archive: "Archive",
  reopen: "Reopen",
  reject: "Reject",
  republish: "Republish",
};

export function ModerationActionForm({
  action,
  jobId,
  initialState = initialModerationActionState,
}: {
  action: ModerationAction;
  jobId: string;
  initialState?: ModerationActionState;
}) {
  const [state, formAction] = useActionState(actionFunctions[action], initialState);

  return (
    <form
      action={formAction}
      className={cn("grid gap-1", (action === "archive" || action === "republish") && "col-span-2 sm:col-span-1")}
    >
      <input type="hidden" name="jobId" value={jobId} />
      <ModerationSubmitButton action={action} />
      {state.message ? (
        <p
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
          className={cn(
            "max-w-56 text-xs leading-5",
            state.status === "error" ? "text-destructive" : "text-emerald-700 dark:text-emerald-300",
          )}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function ModerationSubmitButton({ action }: { action: ModerationAction }) {
  const { pending } = useFormStatus();
  const label = actionLabels[action];
  const variant = action === "approve" ? "default" : "outline";
  return (
    <Button
      type="submit"
      size="sm"
      variant={variant}
      className="w-full sm:w-auto"
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? `${label}…` : label}
    </Button>
  );
}

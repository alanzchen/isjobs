"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  approveJobAction,
  archiveJobAction,
  rejectJobAction,
} from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import {
  initialModerationActionState,
  type ModerationActionState,
} from "@/lib/action-states";
import { cn } from "@/lib/utils";

type ModerationAction = "approve" | "archive" | "reject";

const actionFunctions = {
  approve: approveJobAction,
  archive: archiveJobAction,
  reject: rejectJobAction,
};

const actionLabels = {
  approve: "Approve",
  archive: "Archive",
  reject: "Reject",
};

export function ModerationActionForm({
  action,
  jobId,
  mobile = false,
  initialState = initialModerationActionState,
}: {
  action: ModerationAction;
  jobId: string;
  mobile?: boolean;
  initialState?: ModerationActionState;
}) {
  const [state, formAction] = useActionState(actionFunctions[action], initialState);

  return (
    <form
      action={formAction}
      className={cn("grid gap-1", mobile && action === "archive" && "col-span-2")}
    >
      <input type="hidden" name="jobId" value={jobId} />
      <ModerationSubmitButton action={action} mobile={mobile} />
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

function ModerationSubmitButton({
  action,
  mobile,
}: {
  action: ModerationAction;
  mobile: boolean;
}) {
  const { pending } = useFormStatus();
  const label = actionLabels[action];
  const variant = action === "reject" || (action === "archive" && mobile) ? "outline" : action === "archive" ? "ghost" : "default";
  return (
    <Button
      type="submit"
      size="sm"
      variant={variant}
      className={mobile ? "w-full" : undefined}
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? `${label}…` : label}
    </Button>
  );
}

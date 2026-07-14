"use client";

import { Check } from "lucide-react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  updateApplicationStatusAction,
} from "@/app/actions/applications";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  initialApplicationStatusActionState,
  type ApplicationStatusActionState,
} from "@/lib/action-states";
import { applicationStatuses, type ApplicationStatus } from "@/lib/domain";
import { titleize } from "@/lib/utils";

export function ApplicationStatusForm({
  applicationId,
  initialStatus,
  initialState = initialApplicationStatusActionState,
}: {
  applicationId: string;
  initialStatus: ApplicationStatus;
  initialState?: ApplicationStatusActionState;
}) {
  const [state, formAction] = useActionState(updateApplicationStatusAction, initialState);

  return (
    <form action={formAction} className="rounded-md border bg-card p-4 sm:p-5">
      <input type="hidden" name="applicationId" value={applicationId} />
      <div>
        <h2 className="font-semibold">Add update or note</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Record a status change or add context to the timeline.
        </p>
      </div>
      {state.message ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            state.status === "error"
              ? "mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              : "mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
          }
        >
          {state.message}
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)_auto] lg:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="status" className="text-xs font-semibold uppercase text-muted-foreground">
            Status
          </Label>
          <Select id="status" name="status" defaultValue={initialStatus} className="h-10 bg-background">
            {applicationStatuses.map((status) => (
              <option key={status} value={status}>
                {titleize(status)}
              </option>
            ))}
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="note" className="text-xs font-semibold uppercase text-muted-foreground">
            Note
          </Label>
          <Textarea
            id="note"
            name="note"
            rows={2}
            maxLength={5000}
            className="min-h-16 resize-y bg-background"
            placeholder="Add context, follow-up, or decision notes..."
          />
        </div>
        <UpdateButton />
      </div>
    </form>
  );
}

function UpdateButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-10 w-full px-4 lg:w-auto" disabled={pending} aria-disabled={pending}>
      <Check className="h-4 w-4" />
      {pending ? "Saving…" : "Save update"}
    </Button>
  );
}

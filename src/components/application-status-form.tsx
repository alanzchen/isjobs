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
import { applicationStatuses, type ApplicationStatus } from "@/lib/domain-values";
import { titleize } from "@/lib/utils";

export function ApplicationStatusForm({
  applicationId,
  initialStatus,
  initialUpdatedAt,
  initialState = initialApplicationStatusActionState,
}: {
  applicationId: string;
  initialStatus: ApplicationStatus;
  initialUpdatedAt: string;
  initialState?: ApplicationStatusActionState;
}) {
  const [state, formAction] = useActionState(updateApplicationStatusAction, initialState);

  return (
    <form key={initialUpdatedAt} action={formAction} className="rounded-md border bg-card p-4 sm:p-5">
      <input type="hidden" name="applicationId" value={applicationId} />
      <input type="hidden" name="observedStatus" value={initialStatus} />
      <input type="hidden" name="expectedUpdatedAt" value={initialUpdatedAt} />
      <div className="max-w-4xl">
        <h2 className="font-semibold">Add update or note</h2>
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
        <div className="mt-4 grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="grid content-start gap-1.5">
            <Label htmlFor="status" className="text-sm font-medium">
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
            <Label htmlFor="note" className="text-sm font-medium">
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="note"
              name="note"
              aria-label="Note"
              rows={3}
              maxLength={5000}
              className="min-h-24 resize-y bg-background"
              placeholder="Add context, a follow-up, or a decision..."
            />
          </div>
          <div role="group" aria-label="Update actions" className="flex justify-end md:col-start-2">
            <UpdateButton />
          </div>
        </div>
      </div>
    </form>
  );
}

function UpdateButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-10 w-full px-4 sm:w-auto" disabled={pending} aria-disabled={pending}>
      <Check className="h-4 w-4" />
      {pending ? "Saving…" : "Save update"}
    </Button>
  );
}

"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  initialDisplayNameActionState,
  type DisplayNameActionState,
} from "@/lib/auth-action-state";

type DisplayNameAction = (
  state: DisplayNameActionState,
  formData: FormData,
) => Promise<DisplayNameActionState>;

export function AccountProfileForm({
  displayName,
  action,
}: {
  displayName: string;
  action: DisplayNameAction;
}) {
  const [state, formAction] = useActionState(action, {
    ...initialDisplayNameActionState,
    value: displayName,
  });
  const errorId = state.fieldError ? "display-name-error" : undefined;

  return (
    <form action={formAction} className="rounded-md border bg-card p-4 sm:p-5">
      {state.message ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {state.message}
        </div>
      ) : null}

      <div className="grid max-w-xl gap-2">
        <Label htmlFor="display-name">Display name</Label>
        <Input
          id="display-name"
          name="name"
          defaultValue={state.value}
          aria-invalid={Boolean(state.fieldError)}
          aria-describedby={["display-name-description", errorId].filter(Boolean).join(" ")}
          minLength={2}
          maxLength={100}
          autoComplete="name"
          required
        />
        <p id="display-name-description" className="text-xs leading-5 text-muted-foreground">
          This name appears with public job contributions unless you submit anonymously.
        </p>
        {state.fieldError ? (
          <p id={errorId} className="text-xs text-destructive">
            {state.fieldError}
          </p>
        ) : null}
      </div>

      <DisplayNameSubmitButton />
    </form>
  );
}

function DisplayNameSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="mt-4 w-fit" disabled={pending} aria-disabled={pending}>
      {pending ? "Saving…" : "Save display name"}
    </Button>
  );
}

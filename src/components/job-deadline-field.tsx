"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DeadlinePolicy = "final" | "priority";

export function JobDeadlineField({
  id,
  defaultDeadline,
  defaultIsPriority,
  error,
}: {
  id: string;
  defaultDeadline: string;
  defaultIsPriority: boolean;
  error?: string;
}) {
  const initialPolicy: DeadlinePolicy =
    defaultDeadline && defaultIsPriority ? "priority" : "final";
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [policy, setPolicy] = useState<DeadlinePolicy>(initialPolicy);
  const [draftPolicy, setDraftPolicy] = useState<DeadlinePolicy>(initialPolicy);
  const [policyOpen, setPolicyOpen] = useState(false);
  const errorId = `${id}-error`;
  const policyLabel = deadlinePolicyLabel(policy);

  function handleDeadlineChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextDeadline = event.target.value;
    setDeadline(nextDeadline);
    if (!nextDeadline) {
      setPolicy("final");
      setDraftPolicy("final");
      setPolicyOpen(false);
    }
  }

  function handlePolicyOpenChange(open: boolean) {
    if (open) {
      setDraftPolicy(policy);
    }
    setPolicyOpen(open);
  }

  return (
    <div className="grid gap-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <Label htmlFor={id}>Deadline</Label>
        {deadline ? (
          <Dialog.Root open={policyOpen} onOpenChange={handlePolicyOpenChange}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-label={`Deadline policy: ${policyLabel}`}
                className="relative -my-2 inline-flex min-h-9 min-w-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:-inset-y-1 after:inset-x-0 sm:min-h-8"
              >
                <span className="truncate">{policyLabel}</span>
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" />
              <Dialog.Content
                className="fixed inset-x-0 bottom-0 z-50 max-h-[90vh] overflow-y-auto rounded-t-xl border bg-card p-5 shadow-xl focus:outline-none sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(28rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-md"
                style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
              >
                <span
                  aria-hidden="true"
                  className="mx-auto mb-4 block h-1 w-10 rounded-full bg-muted-foreground/40 sm:hidden"
                />
                <Dialog.Title className="text-lg font-semibold">
                  Deadline policy
                </Dialog.Title>
                <Dialog.Description className="sr-only">
                  Choose whether applications close on the deadline or may remain open afterward.
                </Dialog.Description>
                <div
                  role="radiogroup"
                  aria-label="Deadline policy"
                  className="mt-4 divide-y divide-border"
                >
                  <DeadlinePolicyOption
                    groupName={`${id}-deadline-policy`}
                    value="final"
                    checked={draftPolicy === "final"}
                    label="Final deadline"
                    description="Applications close on this date."
                    onChange={setDraftPolicy}
                  />
                  <DeadlinePolicyOption
                    groupName={`${id}-deadline-policy`}
                    value="priority"
                    checked={draftPolicy === "priority"}
                    label="Priority, then rolling"
                    description="Review by this date; applications may stay open afterward."
                    onChange={setDraftPolicy}
                  />
                </div>
                <Dialog.Close asChild>
                  <Button
                    type="button"
                    className="mt-5 min-h-11 w-full"
                    onClick={() => setPolicy(draftPolicy)}
                  >
                    Done
                  </Button>
                </Dialog.Close>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        ) : null}
      </div>
      <div className="flex h-9 min-w-0 w-full overflow-hidden rounded-md border border-input bg-background px-3 py-1 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring">
        <Input
          id={id}
          name="deadline"
          type="date"
          value={deadline}
          onChange={handleDeadlineChange}
          className="h-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      <input
        type="hidden"
        name="deadlineIsPriority"
        value={deadline && policy === "priority" ? "true" : "false"}
      />
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function DeadlinePolicyOption({
  groupName,
  value,
  checked,
  label,
  description,
  onChange,
}: {
  groupName: string;
  value: DeadlinePolicy;
  checked: boolean;
  label: string;
  description: string;
  onChange: (value: DeadlinePolicy) => void;
}) {
  return (
    <label className="flex min-h-16 cursor-pointer items-start gap-3 px-2 py-3 transition-colors hover:bg-muted/30">
      <input
        type="radio"
        name={groupName}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
          {description}
        </span>
      </span>
    </label>
  );
}

function deadlinePolicyLabel(policy: DeadlinePolicy): string {
  return policy === "priority" ? "Priority, then rolling" : "Final deadline";
}

"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  Sparkles,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { reviewJobEditSuggestionAction } from "@/app/actions/job-suggestions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  formatPublicJobEditValue,
  initialJobSuggestionReviewActionState,
  publicJobEditValuesEqual,
  type JobSuggestionField,
  type PublicJobEditValue,
  type ReviewableJobEditSuggestion,
} from "@/lib/job-suggestions";
import { cn } from "@/lib/utils";

type ReviewAction = typeof reviewJobEditSuggestionAction;
type ReviewableField = ReviewableJobEditSuggestion["fields"][number];
type PendingDecision = "accept" | "decline" | undefined;

const declineReasons = [
  ["incorrect", "Incorrect"],
  ["insufficient_evidence", "Insufficient evidence"],
  ["duplicate", "Duplicate"],
  ["outdated", "Outdated"],
  ["other", "Other"],
] as const;

const highRiskConfirmationFields = new Set<JobSuggestionField>([
  "applicationUrl",
  "deadline",
  "deadlineIsPriority",
  "seasonSlug",
  "university",
  "url",
]);

export function JobEditSuggestionsPanel({
  description = "Review proposed metadata corrections before they change the public listing. Only authorized moderators can see this panel.",
  editHref,
  heading = "AI edit suggestions",
  initialSuggestions,
  jobId,
  jobSlug,
  reviewAction = reviewJobEditSuggestionAction,
  sectionId = "ai-edit-suggestions",
  variant = "embedded",
}: {
  description?: string;
  editHref: string;
  heading?: string;
  initialSuggestions: ReviewableJobEditSuggestion[];
  jobId: string;
  jobSlug: string;
  reviewAction?: ReviewAction;
  sectionId?: string;
  variant?: "card" | "embedded";
}) {
  const [resolvedSuggestionIds, setResolvedSuggestionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const pendingCount = initialSuggestions.filter(
    (suggestion) => !resolvedSuggestionIds.has(suggestion.id),
  ).length;
  const markResolved = useCallback((suggestionId: string) => {
    setResolvedSuggestionIds((current) => {
      if (current.has(suggestionId)) {
        return current;
      }
      const next = new Set(current);
      next.add(suggestionId);
      return next;
    });
  }, []);
  const headingId = `${sectionId}-heading`;

  return (
    <section
      id={sectionId}
      aria-labelledby={headingId}
      className={cn(
        "scroll-mt-20",
        variant === "card"
          ? "rounded-md border bg-card p-4 sm:p-5"
          : "mt-6 border-t pt-5",
      )}
      data-job-id={jobId}
      data-job-slug={jobSlug}
    >
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-primary/10 text-primary"
        >
          <Bot className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={headingId} className="text-lg font-semibold">
              {heading}
            </h2>
            <Badge variant="blue">{pendingCount} pending</Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        </div>
        <Button
          asChild
          variant="outline"
          className="ml-[3.25rem] min-h-11 w-[calc(100%_-_3.25rem)] sm:ml-auto sm:min-h-9 sm:w-auto"
        >
          <Link href={editHref}>Open full edit form</Link>
        </Button>
      </div>

      <div className="mt-4 grid gap-4">
        {initialSuggestions.map((suggestion) => (
          <JobEditSuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            editHref={editHref}
            reviewAction={reviewAction}
            onResolved={markResolved}
          />
        ))}
      </div>
    </section>
  );
}

function JobEditSuggestionCard({
  editHref,
  onResolved,
  reviewAction,
  suggestion,
}: {
  editHref: string;
  onResolved: (suggestionId: string) => void;
  reviewAction: ReviewAction;
  suggestion: ReviewableJobEditSuggestion;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    reviewAction,
    initialJobSuggestionReviewActionState,
  );
  const safeFields = useMemo(() => selectableFields(suggestion.fields), [suggestion.fields]);
  const safeFieldSet = useMemo(() => new Set(safeFields), [safeFields]);
  const [selectedFields, setSelectedFields] = useState<Set<JobSuggestionField>>(
    () => new Set(safeFields),
  );
  const [applyOpen, setApplyOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [pendingDecision, setPendingDecision] = useState<PendingDecision>();
  const feedbackRef = useRef<HTMLDivElement>(null);
  const resolvedHeadingRef = useRef<HTMLHeadingElement>(null);
  const selectedFieldList = suggestion.fields
    .map((field) => field.field)
    .filter((field) => safeFieldSet.has(field) && selectedFields.has(field));
  const selectedLabels = suggestion.fields
    .filter(
      (field) =>
        safeFieldSet.has(field.field) && selectedFields.has(field.field),
    )
    .map((field) => field.label);
  const conflicted = suggestion.fields.some(
    (field) => field.state === "conflict" || field.state === "invalid",
  );
  const readyCount = safeFields.length;
  const requiresConfirmation =
    selectedFieldList.length > 1 ||
    selectedFieldList.some((field) => highRiskConfirmationFields.has(field));

  useEffect(() => {
    if (state.status === "success") {
      onResolved(suggestion.id);
      queueMicrotask(() => resolvedHeadingRef.current?.focus());
      router.refresh();
      return;
    }
    if (state.status === "error") {
      queueMicrotask(() => feedbackRef.current?.focus());
      if (state.code === "conflict") {
        router.refresh();
      }
    }
  }, [onResolved, router, state, suggestion.id]);

  function toggleField(field: ReviewableField) {
    if (!isFieldSelectable(field, suggestion.fields)) {
      return;
    }
    const groupFields = readyFieldsInGroup(field, suggestion.fields);
    setSelectedFields((current) => {
      const next = new Set(current);
      const selectGroup = !groupFields.every((candidate) => next.has(candidate));
      for (const candidate of groupFields) {
        if (selectGroup) {
          next.add(candidate);
        } else {
          next.delete(candidate);
        }
      }
      return next;
    });
  }

  if (state.status === "success") {
    const appliedCount = state.appliedFields.length;
    const declined = state.resolution === "declined";
    const superseded = state.resolution === "superseded";
    const resolutionHeading = superseded
      ? "Suggestion superseded"
      : declined
        ? "Suggestion declined"
        : `Applied ${appliedCount} ${appliedCount === 1 ? "field" : "fields"}`;
    return (
      <section
        aria-labelledby={`suggestion-${suggestion.id}-resolved-heading`}
        className={cn(
          "overflow-hidden rounded-md border",
          declined || superseded
            ? "bg-muted/60"
            : "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950",
        )}
      >
        <div className="flex items-start gap-3 p-4">
          <span
            aria-hidden="true"
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-full text-white",
              declined || superseded ? "bg-muted-foreground" : "bg-emerald-700",
            )}
          >
            {declined || superseded ? (
              <XCircle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </span>
          <div>
            <h3
              ref={resolvedHeadingRef}
              id={`suggestion-${suggestion.id}-resolved-heading`}
              tabIndex={-1}
              className="font-semibold outline-none"
            >
              {resolutionHeading}
            </h3>
            <p role="status" aria-live="polite" className="mt-1 text-sm text-muted-foreground">
              {state.message}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby={`suggestion-${suggestion.id}-heading`}
      className="overflow-hidden rounded-md border bg-card"
    >
      <header className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-3 border-b bg-muted/20 p-4 sm:flex">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted text-primary"
        >
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 id={`suggestion-${suggestion.id}-heading`} className="text-sm font-semibold">
            {suggestion.sourceLabel}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
            <span>{sourceKindLabel(suggestion.sourceKind)}</span>
            <span aria-hidden="true" className="text-border">
              •
            </span>
            <time dateTime={suggestion.submittedAt}>
              Suggested {formatSuggestionTimestamp(suggestion.submittedAt)}
            </time>
          </div>
        </div>
        <div className="col-start-2 flex flex-wrap items-center gap-2 sm:ml-auto sm:justify-end">
          <Badge variant="neutral">
            {suggestion.fields.length} {suggestion.fields.length === 1 ? "field" : "fields"} proposed
          </Badge>
          {suggestion.confidence === undefined ? null : (
            <Badge variant="success">
              Agent confidence: {Math.round(suggestion.confidence * 100)}%
            </Badge>
          )}
          {conflicted ? <Badge variant="warning">Needs review</Badge> : null}
        </div>
      </header>

      {state.status === "error" ? (
        <div
          ref={feedbackRef}
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="m-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive outline-none"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{state.message}</p>
        </div>
      ) : null}

      {conflicted ? (
        <div
          role="status"
          className="mx-4 mt-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            This job changed after the suggestion was submitted. Conflicting fields cannot be
            applied from this panel.
          </p>
        </div>
      ) : null}

      <div role="group" aria-label="Select suggested changes to apply" className="px-4">
        {suggestion.fields.map((field) => {
          const selectable = isFieldSelectable(field, suggestion.fields);
          const inputId = `suggestion-${suggestion.id}-field-${field.field}`;
          return (
            <div
              key={field.field}
              className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 gap-y-2 border-b py-4 last:border-b-0 sm:grid-cols-[1.25rem_minmax(0,0.9fr)_1.75rem_minmax(0,1.1fr)]"
            >
              <input
                id={inputId}
                type="checkbox"
                checked={selectable && selectedFields.has(field.field)}
                disabled={!selectable || pending}
                onChange={() => toggleField(field)}
                className="col-start-1 row-start-1 mt-0.5 h-4 w-4 accent-primary disabled:cursor-not-allowed"
              />
              <label
                htmlFor={inputId}
                className={cn(
                  "col-start-2 row-start-1 text-sm font-semibold sm:col-span-3",
                  !selectable && "text-muted-foreground",
                )}
              >
                {field.label}
              </label>
              <div className="col-start-2 row-start-2 min-w-0 text-sm text-muted-foreground">
                <ValueEyebrow>Current</ValueEyebrow>
                <SuggestionValue field={field.field} value={field.currentValue} />
                {field.state === "conflict" && !isGroupOnlyConflict(field) ? (
                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                    Base when suggested:{" "}
                    {formatPublicJobEditValue(field.field, field.baseValue)}
                  </p>
                ) : null}
              </div>
              <ArrowRight
                aria-hidden="true"
                className="col-start-3 row-start-2 mt-5 hidden h-4 w-4 justify-self-center text-muted-foreground sm:block"
              />
              <div className="col-start-2 row-start-3 min-w-0 border-l-[3px] border-primary/30 pl-3 text-sm font-semibold sm:col-start-4 sm:row-start-2 sm:border-l-0 sm:pl-0">
                <ValueEyebrow>Proposed</ValueEyebrow>
                <SuggestionValue field={field.field} value={field.proposedValue} />
                <FieldState field={field} selectable={selectable} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 border-t bg-muted/20 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Agent rationale
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
            {suggestion.rationale}
          </p>
        </div>
        <details className="group rounded-md border bg-card">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            Review evidence ({suggestion.evidence.length})
          </summary>
          <ul className="grid gap-3 border-t p-3">
            {suggestion.evidence.map((evidence, index) => (
              <li
                key={`${evidence.url}-${index}`}
                className="grid gap-1 border-b pb-3 last:border-b-0 last:pb-0"
              >
                <a
                  href={evidence.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex w-fit max-w-full items-center gap-1.5 break-words text-sm font-semibold text-primary hover:underline"
                  aria-label={`${evidence.title} (opens in a new tab)`}
                >
                  <span>{evidence.title}</span>
                  <ExternalLink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                </a>
                <span className="text-xs text-muted-foreground">
                  {evidenceHostname(evidence.url)}
                </span>
                {evidence.quote ? (
                  <blockquote className="mt-1 border-l-[3px] pl-3 text-xs leading-5 text-muted-foreground">
                    {evidence.quote}
                  </blockquote>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      </div>

      <footer className="grid grid-cols-2 items-center gap-2 border-t p-4 sm:flex sm:justify-end">
        <p className="col-span-2 mb-1 text-xs leading-5 text-muted-foreground sm:mb-0 sm:mr-auto">
          {selectionSummary(selectedFieldList.length, readyCount)}
        </p>
        {selectedFieldList.length === 0 ? (
          <Button
            asChild
            variant="outline"
            className="min-h-11 w-full whitespace-normal leading-4 sm:min-h-9 sm:w-auto"
          >
            <Link href={editHref}>Open full edit form</Link>
          </Button>
        ) : null}
        <DeclineDialog
          action={formAction}
          busy={pending}
          open={declineOpen}
          pending={pending && pendingDecision === "decline"}
          suggestionId={suggestion.id}
          onOpenChange={setDeclineOpen}
          onSubmit={() => {
            setPendingDecision("decline");
            setDeclineOpen(false);
          }}
        />
        {selectedFieldList.length > 0 ? (
          <ApplyDialog
            action={formAction}
            busy={pending}
            direct={selectedFieldList.length === 1 && !requiresConfirmation}
            fields={selectedFieldList}
            fieldLabels={selectedLabels}
            open={applyOpen}
            pending={pending && pendingDecision === "accept"}
            readyCount={readyCount}
            suggestionId={suggestion.id}
            onOpenChange={setApplyOpen}
            onSubmit={() => {
              setPendingDecision("accept");
              setApplyOpen(false);
            }}
          />
        ) : null}
      </footer>
    </section>
  );
}

function ApplyDialog({
  action,
  busy,
  direct,
  fieldLabels,
  fields,
  onOpenChange,
  onSubmit,
  open,
  pending,
  readyCount,
  suggestionId,
}: {
  action: (payload: FormData) => void;
  busy: boolean;
  direct: boolean;
  fieldLabels: string[];
  fields: JobSuggestionField[];
  onOpenChange: (open: boolean) => void;
  onSubmit: () => void;
  open: boolean;
  pending: boolean;
  readyCount: number;
  suggestionId: string;
}) {
  const formFields = (
    <>
      <input type="hidden" name="suggestionId" value={suggestionId} />
      <input type="hidden" name="decision" value="accept" />
      {fields.map((field) => (
        <input key={field} type="hidden" name="fields" value={field} />
      ))}
    </>
  );

  if (direct) {
    return (
      <form
        action={action}
        onSubmit={onSubmit}
        className="order-2 col-span-2 sm:order-none sm:col-span-1"
      >
        {formFields}
        <Button
          type="submit"
          className="min-h-11 w-full sm:min-h-9 sm:w-auto"
          disabled={busy}
          aria-disabled={busy}
          aria-busy={pending}
        >
          {pending ? "Applying…" : `Apply selected (${fields.length})`}
        </Button>
      </form>
    );
  }

  const descriptionId = `suggestion-${suggestionId}-apply-description`;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <Dialog.Trigger asChild>
        <Button
          type="button"
          className="order-2 col-span-2 min-h-11 w-full sm:order-none sm:col-span-1 sm:min-h-9 sm:w-auto"
          disabled={busy}
          aria-disabled={busy}
        >
          Apply selected ({fields.length})
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-describedby={descriptionId}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-xl border bg-card p-5 shadow-xl focus:outline-none sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(30rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-md"
          style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        >
          <span
            aria-hidden="true"
            className="mx-auto mb-4 block h-1 w-10 rounded-full bg-muted-foreground/40 sm:hidden"
          />
          <Dialog.Title className="text-lg font-semibold">
            Apply {fields.length} suggested {fields.length === 1 ? "change" : "changes"}?
          </Dialog.Title>
          <Dialog.Description
            id={descriptionId}
            className="mt-2 text-sm leading-6 text-muted-foreground"
          >
            The public job listing will update immediately. The changes will appear in edit
            history.
            {fields.length < readyCount
              ? " Unselected ready fields will be recorded as not applied."
              : null}
          </Dialog.Description>
          <div className="mt-4 rounded-md border bg-muted/30 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Selected fields
            </p>
            <ul className="mt-2 grid gap-1 text-sm">
              {fieldLabels.map((label) => (
                <li key={label} className="flex items-center gap-2">
                  <Check aria-hidden="true" className="h-4 w-4 text-emerald-700" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <form action={action} onSubmit={onSubmit} className="mt-5 grid gap-2 sm:grid-cols-2">
            {formFields}
            <Button
              type="submit"
              className="min-h-11 w-full sm:order-2"
              disabled={busy}
              aria-disabled={busy}
              aria-busy={pending}
            >
              {pending ? "Applying…" : "Apply changes"}
            </Button>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full"
                disabled={busy}
              >
                Cancel
              </Button>
            </Dialog.Close>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DeclineDialog({
  action,
  busy,
  onOpenChange,
  onSubmit,
  open,
  pending,
  suggestionId,
}: {
  action: (payload: FormData) => void;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: () => void;
  open: boolean;
  pending: boolean;
  suggestionId: string;
}) {
  const reasonId = `suggestion-${suggestionId}-decline-reason`;
  const noteId = `suggestion-${suggestionId}-decline-note`;
  const descriptionId = `suggestion-${suggestionId}-decline-description`;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <Dialog.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          className="order-3 min-h-11 w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:order-none sm:min-h-9 sm:w-auto"
          disabled={busy}
          aria-disabled={busy}
        >
          Decline
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-describedby={descriptionId}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-xl border bg-card p-5 shadow-xl focus:outline-none sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(30rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-md"
          style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
        >
          <span
            aria-hidden="true"
            className="mx-auto mb-4 block h-1 w-10 rounded-full bg-muted-foreground/40 sm:hidden"
          />
          <Dialog.Title className="text-lg font-semibold">Decline this suggestion?</Dialog.Title>
          <Dialog.Description
            id={descriptionId}
            className="mt-2 text-sm leading-6 text-muted-foreground"
          >
            The public job will not change. The decision and private note will remain in the
            moderation audit trail.
          </Dialog.Description>
          <form action={action} onSubmit={onSubmit} className="mt-5 grid gap-4">
            <input type="hidden" name="suggestionId" value={suggestionId} />
            <input type="hidden" name="decision" value="decline" />
            <div className="grid gap-2">
              <Label htmlFor={reasonId}>Reason</Label>
              <Select id={reasonId} name="reason" defaultValue="" required>
                <option value="" disabled>
                  Select a reason
                </option>
                {declineReasons.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={noteId}>
                Private note{" "}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id={noteId}
                name="note"
                rows={4}
                maxLength={1000}
                className="resize-y"
                placeholder="Add a private note for other moderators. This is not sent to the agent in version 1."
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="submit"
                variant="destructive"
                className="min-h-11 w-full sm:order-2"
                disabled={busy}
                aria-disabled={busy}
                aria-busy={pending}
              >
                {pending ? "Declining…" : "Decline suggestion"}
              </Button>
              <Dialog.Close asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  disabled={busy}
                >
                  Cancel
                </Button>
              </Dialog.Close>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ValueEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-1 block text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </span>
  );
}

function SuggestionValue({
  field,
  value,
}: {
  field: JobSuggestionField;
  value: PublicJobEditValue;
}) {
  const formatted = formatPublicJobEditValue(field, value);
  if (
    (field === "url" || field === "applicationUrl") &&
    typeof value === "string" &&
    value
  ) {
    return (
      <a
        href={value}
        target="_blank"
        rel="noreferrer noopener"
        className="break-all text-primary hover:underline"
        aria-label={`${formatted} (opens in a new tab)`}
      >
        {shortUrl(value)}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return <span className="break-words">{formatted}</span>;
}

function FieldState({
  field,
  selectable,
}: {
  field: ReviewableField;
  selectable: boolean;
}) {
  if (field.state === "already_current") {
    return (
      <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-muted-foreground">
        <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
        Already current
      </span>
    );
  }
  if (field.state === "conflict") {
    if (isGroupOnlyConflict(field)) {
      return (
        <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
          <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
          Grouped with deadline
        </span>
      );
    }
    return (
      <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
        Job changed since suggestion
      </span>
    );
  }
  if (field.state === "invalid" || !selectable) {
    return (
      <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
        <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />
        Needs full review
      </span>
    );
  }
  if (field.derived) {
    return (
      <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary">
        <Check aria-hidden="true" className="h-3.5 w-3.5" />
        Derived from university directory
      </span>
    );
  }
  return (
    <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
      <Check aria-hidden="true" className="h-3.5 w-3.5" />
      Ready to apply
    </span>
  );
}

function isGroupOnlyConflict(field: ReviewableField): boolean {
  return (
    field.state === "conflict"
    && field.dependencyGroup === "deadline"
    && publicJobEditValuesEqual(
      field.currentValue,
      field.baseValue,
      field.field,
    )
  );
}

function selectableFields(fields: ReviewableField[]): JobSuggestionField[] {
  return fields
    .filter((field) => isFieldSelectable(field, fields))
    .map((field) => field.field);
}

function isFieldSelectable(field: ReviewableField, fields: ReviewableField[]): boolean {
  if (field.state !== "ready") {
    return false;
  }
  if (!field.dependencyGroup) {
    return true;
  }
  return fields
    .filter((candidate) => candidate.dependencyGroup === field.dependencyGroup)
    .every((candidate) => candidate.state !== "conflict" && candidate.state !== "invalid");
}

function readyFieldsInGroup(
  field: ReviewableField,
  fields: ReviewableField[],
): JobSuggestionField[] {
  if (!field.dependencyGroup) {
    return [field.field];
  }
  return fields
    .filter(
      (candidate) =>
        candidate.dependencyGroup === field.dependencyGroup && candidate.state === "ready",
    )
    .map((candidate) => candidate.field);
}

function selectionSummary(selectedCount: number, readyCount: number): string {
  if (readyCount === 0) {
    return "0 fields can be safely applied.";
  }
  if (selectedCount === readyCount) {
    return `All ${readyCount} ready ${readyCount === 1 ? "field is" : "fields are"} selected.`;
  }
  return `${selectedCount} of ${readyCount} ready fields selected.`;
}

function sourceKindLabel(sourceKind: ReviewableJobEditSuggestion["sourceKind"]): string {
  return sourceKind === "oauth_access" ? "OAuth application" : "Personal API token";
}

function formatSuggestionTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function evidenceHostname(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return value;
  }
}

function shortUrl(value: string): string {
  try {
    const url = new URL(value);
    const suffix = `${url.pathname}${url.search}`;
    const shortenedSuffix = suffix.length > 42 ? `${suffix.slice(0, 39)}…` : suffix;
    return `${url.hostname}${shortenedSuffix === "/" ? "" : shortenedSuffix}`;
  } catch {
    return value;
  }
}

"use client";

import Link from "next/link";
import { ChevronDown, LockKeyhole } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { useFormStatus } from "react-dom";

import { submitJobAction } from "@/app/actions/jobs";
import { JobUrlFields } from "@/components/job-url-fields";
import { UniversityCombobox } from "@/components/university-combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { jobTypes, regions, tenureTracks, type Region } from "@/lib/domain-values";
import {
  initialJobSubmissionActionState,
  type JobSubmissionActionState,
} from "@/lib/job-submission-state";
import type { UniversityOption } from "@/lib/universities";
import { titleize } from "@/lib/utils";

export function JobSubmissionForm({
  defaultPrivate = false,
  universities = [],
  initialState,
  publicSubmission = false,
  signedIn = true,
  trackerSeason,
}: {
  defaultPrivate?: boolean;
  universities?: UniversityOption[];
  initialState?: JobSubmissionActionState;
  publicSubmission?: boolean;
  signedIn?: boolean;
  trackerSeason?: { slug: string; name: string };
}) {
  const startingState = initialState ?? {
    ...initialJobSubmissionActionState,
    values: {
      ...initialJobSubmissionActionState.values,
      keepPrivate: defaultPrivate,
    },
  };
  const [state, formAction] = useActionState(submitJobAction, startingState);
  const { values, fieldErrors } = state;
  const [keepPrivateSelected, setKeepPrivateSelected] = useState(values.keepPrivate);
  const [selectedRegion, setSelectedRegion] = useState(values.region);
  const [isRegionLocked, setIsRegionLocked] = useState(false);
  const regionLockTooltipId = useId();

  function selectUniversity(university: UniversityOption) {
    if (regions.includes(university.region)) {
      setSelectedRegion(university.region);
      setIsRegionLocked(true);
      return;
    }
    setIsRegionLocked(false);
  }

  return (
    <form action={formAction} className="grid gap-5 rounded-md border bg-card p-4 sm:p-5">
      <input type="hidden" name="trackerSeasonSlug" value={trackerSeason?.slug ?? ""} />
      {publicSubmission ? (
        <input type="hidden" name="submissionMode" value="public_immediate" />
      ) : null}
      {state.message ? (
        <div role="alert" aria-live="polite" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {state.message}
        </div>
      ) : null}

      {keepPrivateSelected && trackerSeason ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md border bg-muted/20 px-3 py-3 sm:px-4"
        >
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Private tracker season
          </p>
          <p className="mt-1 text-sm font-medium">{trackerSeason.name}</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            This job will be saved only to this season&apos;s private tracker.
          </p>
        </div>
      ) : null}

      <Field label="Position name" htmlFor="positionName" required error={fieldErrors.positionName}>
        <Input
          id="positionName"
          name="positionName"
          placeholder="Assistant Professor in Information Systems"
          defaultValue={values.positionName}
          minLength={3}
          maxLength={200}
          required
          aria-invalid={Boolean(fieldErrors.positionName)}
          aria-describedby={fieldErrors.positionName ? "positionName-error" : undefined}
        />
      </Field>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="University" htmlFor="university" required error={fieldErrors.university}>
          <UniversityCombobox
            id="university"
            name="university"
            initialOptions={universities}
            placeholder="University of Minnesota"
            defaultValue={values.university}
            minLength={2}
            maxLength={200}
            required
            aria-invalid={Boolean(fieldErrors.university)}
            aria-describedby={`university-guidance${fieldErrors.university ? " university-error" : ""}`}
            onOptionSelect={selectUniversity}
            onQueryChange={() => setIsRegionLocked(false)}
          />
          <p id="university-guidance" className="text-xs leading-5 text-muted-foreground">
            {publicSubmission
              ? "Existing universities infer location and region automatically. For a new institution, select its region."
              : "Existing universities infer location and region automatically. New institutions use the selected region."}
          </p>
        </Field>

        <Field label="School & department" htmlFor="schoolDepartment" error={fieldErrors.schoolDepartment}>
          <Input
            id="schoolDepartment"
            name="schoolDepartment"
            placeholder="School of Business, Information Systems"
            defaultValue={values.schoolDepartment}
            maxLength={300}
            aria-invalid={Boolean(fieldErrors.schoolDepartment)}
            aria-describedby={fieldErrors.schoolDepartment ? "schoolDepartment-error" : undefined}
          />
        </Field>
      </div>

      <JobUrlFields
        defaultOriginalUrl={values.url}
        defaultApplicationUrl={values.applicationUrl}
        defaultApplicationUrlSameAsOriginal={values.applicationUrlSameAsOriginal}
        originalUrlError={fieldErrors.url}
        applicationUrlError={fieldErrors.applicationUrl}
      />

      <fieldset
        className="grid gap-2"
        aria-invalid={Boolean(fieldErrors.type)}
        aria-describedby={fieldErrors.type ? "type-error" : undefined}
      >
        <legend className="text-sm font-medium">
          Type <span aria-hidden="true" className="text-destructive">*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {jobTypes.map((type) => (
            <label key={type} className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
              <input
                type="checkbox"
                name="type"
                value={type}
                defaultChecked={values.type.includes(type)}
                className="h-4 w-4"
              />
              {type}
            </label>
          ))}
        </div>
        <FieldError id="type-error" message={fieldErrors.type} />
      </fieldset>

      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Tenure track" htmlFor="tenureTrack" required error={fieldErrors.tenureTrack}>
          <Select
            id="tenureTrack"
            name="tenureTrack"
            required
            defaultValue={values.tenureTrack}
            aria-invalid={Boolean(fieldErrors.tenureTrack)}
            aria-describedby={fieldErrors.tenureTrack ? "tenureTrack-error" : undefined}
          >
            {tenureTracks.map((track) => (
              <option key={track} value={track}>
                {titleize(track)}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Job posted" htmlFor="postedOn" error={fieldErrors.postedOn}>
          <div className="flex h-9 min-w-0 w-full overflow-hidden rounded-md border border-input bg-background px-3 py-1 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring">
            <Input
              id="postedOn"
              name="postedOn"
              type="date"
              defaultValue={values.postedOn}
              className="h-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
              aria-invalid={Boolean(fieldErrors.postedOn)}
              aria-describedby={`postedOn-guidance${fieldErrors.postedOn ? " postedOn-error" : ""}`}
            />
          </div>
          <p id="postedOn-guidance" className="text-xs leading-5 text-muted-foreground">
            Date shown on the employer&apos;s original posting, if known.
          </p>
        </Field>

        <Field label="Deadline" htmlFor="deadline" error={fieldErrors.deadline}>
          <div className="flex h-9 min-w-0 w-full overflow-hidden rounded-md border border-input bg-background px-3 py-1 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring">
            <Input
              id="deadline"
              name="deadline"
              type="date"
              defaultValue={values.deadline}
              className="h-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
              aria-invalid={Boolean(fieldErrors.deadline)}
              aria-describedby={fieldErrors.deadline ? "deadline-error" : undefined}
            />
          </div>
        </Field>

        <Field label="Region" htmlFor="region" required error={fieldErrors.region}>
          <div className="relative">
            <Select
              id="region"
              name="region"
              required
              disabled={isRegionLocked}
              value={selectedRegion}
              onChange={(event) => setSelectedRegion(event.target.value as Region)}
              className={isRegionLocked ? "appearance-none pr-9 disabled:opacity-70" : undefined}
              aria-invalid={Boolean(fieldErrors.region)}
              aria-describedby={[
                isRegionLocked ? regionLockTooltipId : "",
                fieldErrors.region ? "region-error" : "",
              ].filter(Boolean).join(" ") || undefined}
            >
              {regions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </Select>
            {isRegionLocked ? (
              <>
                <input type="hidden" name="region" value={selectedRegion} />
                <span className="group absolute inset-y-0 right-1 flex items-center">
                  <button
                    type="button"
                    aria-label="Region locked"
                    aria-describedby={regionLockTooltipId}
                    className="flex h-7 w-7 items-center justify-center rounded-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                  <span
                    id={regionLockTooltipId}
                    role="tooltip"
                    className="pointer-events-none invisible absolute bottom-full right-0 z-50 mb-1.5 w-max max-w-52 rounded-md bg-foreground px-2 py-1.5 text-xs leading-4 text-background opacity-0 shadow-md transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                  >
                    Set automatically from the university directory.
                  </span>
                </span>
              </>
            ) : null}
          </div>
        </Field>
      </div>

      <div className="rounded-md border bg-muted/15">
        {publicSubmission && !signedIn ? (
          <SignedOutSubmissionOptions />
        ) : (
          <fieldset className="grid gap-3 p-3 sm:p-4">
            <legend className="sr-only">Submission options</legend>
            <div>
              <h2 className="text-sm font-semibold">Submission options</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {publicSubmission
                  ? "Public submissions appear immediately unless you save one privately."
                  : "These choices change attribution and visibility independently."}
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <OptionCheckbox
                id="submitterAnonymous"
                name="submitterAnonymous"
                title="Submit anonymously"
                description="Hide your name publicly while keeping this contribution in your submission history."
                defaultChecked={values.submitterAnonymous}
              />
              <OptionCheckbox
                id="keepPrivate"
                name="keepPrivate"
                title="Keep private"
                description={
                  signedIn
                    ? "Save only to your tracker; skip the public listing."
                    : "Sign in required to save only to your private tracker."
                }
                defaultChecked={values.keepPrivate}
                disabled={!signedIn}
                onCheckedChange={setKeepPrivateSelected}
              />
            </div>
          </fieldset>
        )}
        <div
          className={`flex flex-col gap-3 border-t px-3 py-3 sm:flex-row sm:items-center sm:px-4 ${
            publicSubmission ? "sm:justify-end" : "sm:justify-between"
          }`}
        >
          {!publicSubmission ? (
            <p className="text-xs leading-5 text-muted-foreground">
              Public jobs appear immediately. Keep private saves only to your tracker.
            </p>
          ) : null}
          <SubmissionButton />
        </div>
      </div>
    </form>
  );
}

function SignedOutSubmissionOptions() {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  return (
    <>
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4">
        <button
          type="button"
          aria-controls={panelId}
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="min-w-0 flex-1">
            <span role="heading" aria-level={2} className="block text-sm font-semibold">
              Submission options
            </span>
            <span className="mt-1 block text-xs leading-5 text-muted-foreground">
              Public submissions appear immediately. Sign in to get recognition or save one privately.
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </button>
        <Link
          href="/sign-in?returnTo=%2Fjobs%2Fnew"
          className="shrink-0 self-start rounded-md border bg-background px-3 py-1.5 text-sm font-medium text-primary shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:self-auto"
        >
          Sign in
        </Link>
      </div>
      <fieldset id={panelId} hidden={!expanded} className="border-t p-3 sm:p-4">
        <legend className="sr-only">Submission options</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <OptionCheckbox
            id="getRecognition"
            name="getRecognition"
            title="Get recognition"
            description="Receive public credit and add this contribution to your submission history."
            disabled
            fullWidth
          />
          <OptionCheckbox
            id="keepPrivate"
            name="keepPrivate"
            title="Keep private"
            description="Sign in required to save only to your private tracker."
            disabled
            fullWidth
          />
        </div>
      </fieldset>
    </>
  );
}

function SubmissionButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full sm:w-auto" disabled={pending} aria-disabled={pending}>
      {pending ? "Submitting…" : "Submit job"}
    </Button>
  );
}

function SubmissionOptionCard({
  children,
  disabled = false,
  fullWidth = false,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <div
      className={`h-full min-w-0 rounded-md border bg-background px-3 py-3 ${
        disabled ? "border-dashed bg-muted/30" : ""
      } ${fullWidth ? "sm:col-span-2" : ""}`}
    >
      {children}
    </div>
  );
}

function OptionCheckbox({
  id,
  name,
  title,
  description,
  defaultChecked,
  disabled = false,
  fullWidth = false,
  onCheckedChange,
}: {
  id: string;
  name: string;
  title: string;
  description: string;
  defaultChecked?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className={`min-w-0 ${disabled ? "cursor-not-allowed" : "cursor-pointer"} ${
        fullWidth ? "sm:col-span-2" : ""
      }`}
    >
      <SubmissionOptionCard disabled={disabled}>
        <span className="flex min-w-0 items-start gap-2">
          <input
            id={id}
            type="checkbox"
            name={name}
            value="true"
            defaultChecked={defaultChecked}
            disabled={disabled}
            onChange={(event) => onCheckedChange?.(event.currentTarget.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-medium leading-5">
              {title}
              {disabled ? (
                <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />
              ) : null}
            </span>
            <span className="block text-xs leading-5 text-muted-foreground">{description}</span>
          </span>
        </span>
      </SubmissionOptionCard>
    </label>
  );
}

function Field({
  label,
  htmlFor,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor}>
        {label}{" "}
        {required ? (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        ) : null}
      </Label>
      {children}
      <FieldError id={`${htmlFor}-error`} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

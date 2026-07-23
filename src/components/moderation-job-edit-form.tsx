"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { updateModerationJobAction, updateSubmittedJobAction } from "@/app/actions/jobs";
import { JobUrlFields } from "@/components/job-url-fields";
import { UniversityCombobox } from "@/components/university-combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { JobRecord, SeasonRecord } from "@/lib/db/types";
import { jobTypes, regions, tenureTracks } from "@/lib/domain-values";
import type { JobEditActionState } from "@/lib/job-edit-state";
import type { UniversityOption } from "@/lib/universities";
import { titleize } from "@/lib/utils";

export function ModerationJobEditForm({
  job,
  seasons,
  universities,
  mode = "moderation",
}: {
  job: JobRecord;
  seasons?: SeasonRecord[];
  universities: UniversityOption[];
  mode?: "moderation" | "submission";
}) {
  const initialState: JobEditActionState = {
    status: "idle",
    message: "",
    fieldErrors: {},
    values: {
      seasonId: job.seasonId ?? "",
      positionName: job.positionName,
      university: job.university,
      schoolDepartment: job.schoolDepartment,
      url: job.url,
      applicationUrl: job.applicationUrl,
      applicationUrlSameAsOriginal:
        Boolean(job.applicationUrl) && job.applicationUrl === job.url,
      type: job.type,
      tenureTrack: job.tenureTrack,
      deadline: job.deadline,
      postedOn: job.postedOn,
      region: job.region,
    },
  };
  const updateAction = mode === "submission" ? updateSubmittedJobAction : updateModerationJobAction;
  const [state, formAction] = useActionState(updateAction, initialState);
  const { values, fieldErrors } = state;

  return (
    <form action={formAction} className="grid gap-5 rounded-md border bg-card p-4 sm:p-5">
      <input type="hidden" name="jobId" value={job.id} />
      {state.message ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" : "rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"}
        >
          {state.message}
        </div>
      ) : null}

      {mode === "moderation" ? (
        <Field label="Season" htmlFor="edit-season" required error={fieldErrors.seasonId}>
          <Select id="edit-season" name="seasonId" defaultValue={values.seasonId} required>
            <option value="" disabled>Select a season</option>
            {(seasons ?? []).map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
          </Select>
        </Field>
      ) : (
        <input type="hidden" name="seasonId" value={job.seasonId ?? ""} />
      )}

      <Field label="Position name" htmlFor="edit-position-name" required error={fieldErrors.positionName}>
        <Input id="edit-position-name" name="positionName" defaultValue={values.positionName} minLength={3} maxLength={200} required />
      </Field>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="University" htmlFor="edit-university" required error={fieldErrors.university}>
          <UniversityCombobox
            id="edit-university"
            name="university"
            initialOptions={universities}
            defaultValue={values.university}
            minLength={2}
            maxLength={200}
            required
          />
          <p className="text-xs leading-5 text-muted-foreground">Known institutions use their canonical name and region.</p>
        </Field>
        <Field label="School & department" htmlFor="edit-department" error={fieldErrors.schoolDepartment}>
          <Input id="edit-department" name="schoolDepartment" defaultValue={values.schoolDepartment} maxLength={300} />
        </Field>
      </div>

      <JobUrlFields
        idPrefix="edit"
        defaultOriginalUrl={values.url}
        defaultApplicationUrl={values.applicationUrl}
        defaultApplicationUrlSameAsOriginal={values.applicationUrlSameAsOriginal}
        originalUrlError={fieldErrors.url}
        applicationUrlError={fieldErrors.applicationUrl}
      />

      <fieldset className="grid gap-2" aria-describedby={fieldErrors.type ? "edit-type-error" : undefined}>
        <legend className="text-sm font-medium">Type</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {jobTypes.map((type) => (
            <label key={type} className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
              <input type="checkbox" name="type" value={type} defaultChecked={values.type.includes(type)} className="h-4 w-4" />
              {type}
            </label>
          ))}
        </div>
        <FieldError id="edit-type-error" message={fieldErrors.type} />
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Tenure track" htmlFor="edit-tenure-track" required error={fieldErrors.tenureTrack}>
          <Select id="edit-tenure-track" name="tenureTrack" defaultValue={values.tenureTrack} required>
            {tenureTracks.map((track) => <option key={track} value={track}>{titleize(track)}</option>)}
          </Select>
        </Field>
        <Field label="Deadline" htmlFor="edit-deadline" error={fieldErrors.deadline}>
          <div className="flex h-9 min-w-0 w-full overflow-hidden rounded-md border border-input bg-background px-3 py-1 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring">
            <Input
              id="edit-deadline"
              name="deadline"
              type="date"
              defaultValue={values.deadline}
              className="h-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
            />
          </div>
        </Field>
        <Field label="Job posted" htmlFor="edit-posted-on" error={fieldErrors.postedOn}>
          <div className="flex h-9 min-w-0 w-full overflow-hidden rounded-md border border-input bg-background px-3 py-1 shadow-sm transition-colors focus-within:ring-2 focus-within:ring-ring">
            <Input
              id="edit-posted-on"
              name="postedOn"
              type="date"
              defaultValue={values.postedOn}
              className="h-full rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0"
            />
          </div>
        </Field>
        <Field label="Region" htmlFor="edit-region" required error={fieldErrors.region}>
          <Select id="edit-region" name="region" defaultValue={values.region} required>
            {regions.map((region) => <option key={region} value={region}>{region}</option>)}
          </Select>
        </Field>
      </div>

      <div className="border-t pt-4">
        <p className="mb-3 text-xs leading-5 text-muted-foreground">The public permalink and internal source, provenance, owner, and audit fields will not change.</p>
        <SaveJobButton />
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  required = false,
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
      <Label htmlFor={htmlFor}>{label}{required ? <span aria-hidden="true"> *</span> : null}</Label>
      {children}
      <FieldError id={`${htmlFor}-error`} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="text-xs text-destructive">{message}</p> : null;
}

function SaveJobButton() {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending} aria-disabled={pending}>{pending ? "Saving…" : "Save job"}</Button>;
}

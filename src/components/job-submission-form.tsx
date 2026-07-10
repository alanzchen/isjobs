import { submitJobAction } from "@/app/actions/jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { UniversityOption } from "@/lib/universities";
import { jobTypes, regions, tenureTracks } from "@/lib/domain";
import { titleize } from "@/lib/utils";

export function JobSubmissionForm({
  defaultPrivate = false,
  universities = [],
}: {
  defaultPrivate?: boolean;
  universities?: UniversityOption[];
}) {
  return (
    <form action={submitJobAction} className="grid gap-5 rounded-md border bg-card p-4 sm:p-5">
      <Field label="Position name" htmlFor="positionName" required>
        <Input id="positionName" name="positionName" placeholder="Assistant Professor in Information Systems" required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="University" htmlFor="university" required>
          <Input
            id="university"
            name="university"
            list="university-options"
            placeholder="University of Minnesota"
            required
          />
          <datalist id="university-options">
            {universities.map((university) => (
              <option
                key={university.id}
                value={university.name}
                label={`${university.city}, ${university.country} - ${university.region}`}
              />
            ))}
          </datalist>
          <p className="text-xs leading-5 text-muted-foreground">
            Existing universities infer location and region automatically. New institutions can be submitted
            with a region for moderation.
          </p>
        </Field>
        <Field label="School & department" htmlFor="schoolDepartment">
          <Input
            id="schoolDepartment"
            name="schoolDepartment"
            placeholder="School of Business, Information Systems"
          />
        </Field>
      </div>
      <Field label="Posting URL" htmlFor="url" required>
        <Input id="url" name="url" type="url" placeholder="https://..." required />
      </Field>
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Type</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {jobTypes.map((type) => (
            <label key={type} className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
              <input type="checkbox" name="type" value={type} className="h-4 w-4" />
              {type}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Tenure track" htmlFor="tenureTrack" required>
          <Select id="tenureTrack" name="tenureTrack" required defaultValue="tenure_track">
            {tenureTracks.map((track) => (
              <option key={track} value={track}>
                {titleize(track)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deadline" htmlFor="deadline">
          <Input id="deadline" name="deadline" type="date" />
        </Field>
        <Field label="Region" htmlFor="region" required>
          <Select id="region" name="region" required defaultValue="North America">
            {regions.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="rounded-md border bg-muted/15">
        <fieldset className="grid gap-3 p-3 sm:p-4">
          <legend className="sr-only">Submission options</legend>
          <div>
            <h2 className="text-sm font-semibold">Submission options</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              These choices change attribution and visibility independently.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <OptionCheckbox
              id="submitterAnonymous"
              name="submitterAnonymous"
              title="Submit anonymously"
              description="Public pages hide your name; moderators can still review it."
            />
            <OptionCheckbox
              id="keepPrivate"
              name="keepPrivate"
              title="Keep private"
              description="Save only to your tracker; skip public listing and moderation."
              defaultChecked={defaultPrivate}
            />
          </div>
        </fieldset>
        <div className="flex flex-col gap-3 border-t px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <p className="text-xs leading-5 text-muted-foreground">
            Regular accounts submit to review; trusted submitters publish immediately.
          </p>
          <Button type="submit" className="w-full sm:w-auto">
            Submit job
          </Button>
        </div>
      </div>
    </form>
  );
}

function OptionCheckbox({
  id,
  name,
  title,
  description,
  defaultChecked,
}: {
  id: string;
  name: string;
  title: string;
  description: string;
  defaultChecked?: boolean;
}) {
  return (
    <label htmlFor={id} className="flex min-w-0 items-start gap-2 rounded-md bg-background px-3 py-2">
      <input
        id={id}
        type="checkbox"
        name={name}
        value="true"
        defaultChecked={defaultChecked}
        className="mt-0.5 h-4 w-4 shrink-0"
      />
      <span className="min-w-0">
        <span className="block text-sm font-medium leading-5">{title}</span>
        <span className="block text-xs leading-5 text-muted-foreground">{description}</span>
      </span>
    </label>
  );
}

function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor}>
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
    </div>
  );
}

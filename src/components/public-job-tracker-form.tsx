import { Database, Plus } from "lucide-react";

import { trackPublicJobAction } from "@/app/actions/applications";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { JobRecord } from "@/lib/db/types";

export function PublicJobTrackerForm({ jobs }: { jobs: JobRecord[] }) {
  return (
    <form action={trackPublicJobAction} className="grid gap-4 rounded-md border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md border bg-background">
          <Database className="h-4 w-4 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">Track a public job</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a published post and open a linked private tracker record.
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="publicJobId">Public job</Label>
          <Select id="publicJobId" name="jobId" defaultValue="" required>
            <option value="" disabled>
              Select a public job
            </option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.positionName} - {job.university}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" disabled={jobs.length === 0} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" />
          Track selected job
        </Button>
      </div>
    </form>
  );
}

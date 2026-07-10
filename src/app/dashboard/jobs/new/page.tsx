import type { Metadata } from "next";

import { JobSubmissionForm } from "@/components/job-submission-form";
import { listUniversityOptions } from "@/lib/db/queries";

export const metadata: Metadata = {
  title: "Submit a job",
  description: "Submit an Information Systems opening for moderation or track it privately.",
};

export default async function NewJobPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = searchParams ? await searchParams : {};
  const defaultPrivate = params.private === "true";
  const universities = await listUniversityOptions();

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Submit a job</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add missing IS openings to the public database. Duplicate URLs are rejected before moderation.
        </p>
      </div>
      <JobSubmissionForm defaultPrivate={defaultPrivate} universities={universities} />
    </div>
  );
}

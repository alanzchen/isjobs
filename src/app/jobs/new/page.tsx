import type { Metadata } from "next";

import { JobSubmissionForm } from "@/components/job-submission-form";
import { getCurrentUser } from "@/lib/auth";
import { listUniversityOptions } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submit a job",
  description: "Publish an Information Systems opening for the community, with or without an account.",
};

export default async function NewPublicJobPage() {
  const [user, universities] = await Promise.all([
    getCurrentUser(),
    listUniversityOptions(),
  ]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto grid max-w-4xl gap-5 px-4 py-6 sm:px-6 sm:py-8"
    >
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Submit a job</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a missing IS opening to the public database. Valid submissions are published immediately,
          and duplicate URLs are rejected.
        </p>
      </div>
      <JobSubmissionForm
        publicSubmission
        signedIn={Boolean(user)}
        universities={universities}
      />
    </main>
  );
}

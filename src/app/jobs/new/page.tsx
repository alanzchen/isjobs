import type { Metadata } from "next";
import { Suspense } from "react";

import { JobSubmissionForm } from "@/components/job-submission-form";
import { getCurrentUser } from "@/lib/auth";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  listPublicUniversityOptions,
} from "@/lib/public-data";

export const metadata: Metadata = {
  title: "Submit a job",
  description: "Publish an Information Systems opening for the community, with or without an account.",
};

export default function NewPublicJobPage() {
  return (
    <Suspense fallback={<NewPublicJobPageFallback />}>
      <NewPublicJobPageContent />
    </Suspense>
  );
}

export async function NewPublicJobPageContent() {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  const universities = await listPublicUniversityOptions();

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
      <Suspense
        fallback={(
          <JobSubmissionForm
            publicSubmission
            signedIn={false}
            universities={universities}
          />
        )}
      >
        <PersonalizedPublicSubmissionForm universities={universities} />
      </Suspense>
    </main>
  );
}

async function PersonalizedPublicSubmissionForm({
  universities,
}: {
  universities: Awaited<ReturnType<typeof listPublicUniversityOptions>>;
}) {
  const user = await getCurrentUser();
  return (
    <JobSubmissionForm
      publicSubmission
      signedIn={Boolean(user)}
      universities={universities}
    />
  );
}

function NewPublicJobPageFallback() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid max-w-4xl gap-5 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Submit a job</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a missing IS opening to the public database. Loading the submission form…
        </p>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ModerationJobEditForm } from "@/components/moderation-job-edit-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePageUser } from "@/lib/auth";
import { getSubmittedJobByIdForUser } from "@/lib/db/queries";
import { uuidSchema } from "@/lib/domain";
import { listPublicUniversityOptions } from "@/lib/public-data";

export const metadata: Metadata = {
  title: "Edit submitted job",
  description: "Update a job you submitted while preserving its provenance.",
};

export default async function SubmittedJobEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const returnTo = "/dashboard/submissions";
  await connection();
  const [user, { id }] = await Promise.all([
    requirePageUser(returnTo),
    params,
  ]);
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) notFound();

  const [job, universities] = await Promise.all([
    getSubmittedJobByIdForUser(user.id, parsedId.data),
    listPublicUniversityOptions(),
  ]);
  if (!job) notFound();

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid max-w-4xl gap-5 px-4 py-5 sm:px-6 sm:py-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href={returnTo}>← Submissions</Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold sm:text-3xl">Edit submitted job</h1>
          <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Update your listing details while preserving its season, permalink, and provenance.
        </p>
      </div>
      <ModerationJobEditForm job={job} universities={universities} mode="submission" />
    </main>
  );
}

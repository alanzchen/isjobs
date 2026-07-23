import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ModerationJobEditForm } from "@/components/moderation-job-edit-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePageModerator } from "@/lib/auth";
import {
  getModerationJobById,
  listSeasons,
  listUniversityOptions,
} from "@/lib/db/queries";
import { uuidSchema } from "@/lib/domain";

export const metadata: Metadata = {
  title: "Edit job posting",
  description: "Correct public job listing fields without changing provenance.",
};

export default async function ModerationJobEditPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const [user, { id }] = await Promise.all([
    requirePageModerator("/moderation/jobs"),
    params,
  ]);
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) notFound();
  const job = await getModerationJobById(user, parsedId.data);
  if (!job) notFound();
  const [seasons, universities] = await Promise.all([
    listSeasons(),
    listUniversityOptions(),
  ]);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid max-w-4xl gap-5 px-4 py-5 sm:px-6 sm:py-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link href="/moderation/jobs">← Job moderation</Link></Button>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold sm:text-3xl">Edit job posting</h1>
          <Badge variant={job.status === "published" ? "success" : "warning"}>{job.status}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Correct public listing details while preserving the permalink and internal provenance.</p>
      </div>
      <ModerationJobEditForm job={job} seasons={seasons} universities={universities} />
    </main>
  );
}

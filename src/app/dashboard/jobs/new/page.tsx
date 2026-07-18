import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { JobSubmissionForm } from "@/components/job-submission-form";
import { listPublicSeasons, listPublicUniversityOptions } from "@/lib/public-data";
import { resolveCurrentSeason } from "@/lib/seasons";

export const metadata: Metadata = {
  title: "Submit a job",
  description: "Publish an Information Systems opening or save it privately.",
};

export default async function NewJobPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [params, universities, seasons] = await Promise.all([
    searchParams
      ?? Promise.resolve<Record<string, string | string[] | undefined>>({}),
    listPublicUniversityOptions(),
    listPublicSeasons(),
  ]);
  const defaultPrivate = params.private === "true";
  const requestedSeasonSlug = Array.isArray(params.season) ? undefined : params.season;
  const currentSeason = resolveCurrentSeason(seasons);
  const trackerSeason = requestedSeasonSlug
    ? seasons.find((season) => season.slug === requestedSeasonSlug)
    : currentSeason;
  if (!trackerSeason) notFound();

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">Submit a job</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a missing IS opening to the public database. Valid submissions are published immediately,
          and duplicate URLs are rejected.
        </p>
      </div>
      <JobSubmissionForm
        defaultPrivate={defaultPrivate}
        trackerSeason={{ slug: trackerSeason.slug, name: trackerSeason.name }}
        universities={universities}
      />
    </div>
  );
}

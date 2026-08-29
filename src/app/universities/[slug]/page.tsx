import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";

import { JobDeadline } from "@/components/job-deadline";
import { UniversityPagination } from "@/components/university-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  deferPublicDataToRequestWhenDatabaseUnavailable,
  getPublicUniversityBySlug,
  listPublicUniversityJobsPage,
} from "@/lib/public-data";
import type { PublicJobRecord } from "@/lib/public-records";
import {
  normalizeUniversityDirectoryFilters,
  publicUniversityJobsPageSize,
  safeExternalHttpUrl,
  type UniversityClassificationRecord,
  type UniversityProfileRecord,
} from "@/lib/university-records";
import { formatDate, titleize } from "@/lib/utils";

type UniversityDetailProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  params,
  searchParams,
}: UniversityDetailProps): Promise<Metadata> {
  const [{ slug }, rawSearchParams] = await Promise.all([params, searchParams]);
  const page = normalizeUniversityDirectoryFilters({
    page: rawSearchParams.page,
  }).page;
  const university = await getPublicUniversityBySlug(slug);
  if (!university) notFound();
  const canonicalPath = `/universities/${encodeURIComponent(university.slug)}`;

  return {
    title: university.name,
    description: `Browse ${university.publishedJobCount} published IS Jobs ${
      university.publishedJobCount === 1 ? "record" : "records"
    } across ${university.publishedSeasonCount} ${
      university.publishedSeasonCount === 1 ? "season" : "seasons"
    } for ${university.name}.`,
    alternates: {
      canonical: page > 1
        ? `${canonicalPath}?page=${page}`
        : canonicalPath,
    },
  };
}

export default async function UniversityDetailPage({
  params,
  searchParams,
}: UniversityDetailProps) {
  return UniversityDetailPageContent({ params, searchParams });
}

export async function UniversityDetailPageContent({
  params,
  searchParams,
}: UniversityDetailProps) {
  await deferPublicDataToRequestWhenDatabaseUnavailable();
  const [{ slug }, rawSearchParams] = await Promise.all([params, searchParams]);
  const page = normalizeUniversityDirectoryFilters({
    page: rawSearchParams.page,
  }).page;
  const [university, jobsPage] = await Promise.all([
    getPublicUniversityBySlug(slug),
    listPublicUniversityJobsPage(slug, page),
  ]);
  if (!university || !jobsPage || (page > 1 && jobsPage.jobs.length === 0)) {
    notFound();
  }

  const firstResult = jobsPage.jobs.length > 0
    ? (page - 1) * publicUniversityJobsPageSize + 1
    : 0;
  const lastResult = firstResult + jobsPage.jobs.length - 1;
  const websiteUrl = safeExternalHttpUrl(university.website);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6"
    >
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/universities">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to universities
        </Link>
      </Button>

      <header className="mt-4 border-b pb-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">{university.name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatUniversityLocation(university)}
            </p>
          </div>
          {websiteUrl ? (
            <Button asChild variant="outline" size="sm">
              <a href={websiteUrl} target="_blank" rel="noreferrer">
                University website
                <ExternalLink aria-hidden="true" className="h-4 w-4" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          ) : null}
        </div>
        <dl className="mt-4 grid max-w-lg grid-cols-2 gap-3">
          <Metric
            label="Published openings"
            value={university.publishedJobCount}
          />
          <Metric
            label="Job-market seasons"
            value={university.publishedSeasonCount}
          />
        </dl>
      </header>

      <section aria-labelledby="classification-heading" className="mt-6">
        <h2 id="classification-heading" className="text-xl font-semibold">
          Carnegie classifications
        </h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
          Research activity and institutional classification describe different
          aspects of a university. IS Jobs reports them separately and does not
          infer a teaching mission from a missing research designation.
        </p>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <ClassificationPanel
            classification={university.researchClassification}
            kind="research"
          />
          <ClassificationPanel
            classification={university.institutionalClassification}
            kind="institutional"
          />
        </div>
      </section>

      <section aria-labelledby="job-history-heading" className="mt-7">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="job-history-heading" className="text-xl font-semibold">
              Published job history
            </h2>
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="mt-1 text-sm text-muted-foreground"
            >
              Showing {firstResult}–{lastResult} of {jobsPage.totalCount} published
              {jobsPage.totalCount === 1 ? " opening" : " openings"} across all seasons.
            </p>
          </div>
        </div>

        <div className="mt-3 rounded-md border bg-card">
          <Table
            className="min-w-[60rem]"
            scrollRegionLabel="Published job history table"
          >
            <caption className="sr-only">
              Published IS Jobs records for {university.name}
            </caption>
            <TableHeader>
              <TableRow>
                <TableHead>Season</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Type and track</TableHead>
                <TableHead>Posted</TableHead>
                <TableHead>Deadline</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobsPage.jobs.map((job) => (
                <UniversityJobRow key={job.id} job={job} />
              ))}
            </TableBody>
          </Table>
        </div>

        <UniversityPagination
          ariaLabel={`${university.name} job history pages`}
          basePath={`/universities/${encodeURIComponent(university.slug)}`}
          currentPage={page}
          pageSize={publicUniversityJobsPageSize}
          totalCount={jobsPage.totalCount}
        />
      </section>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2">
      <dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function ClassificationPanel({
  classification,
  kind,
}: {
  classification: UniversityClassificationRecord | null;
  kind: "research" | "institutional";
}) {
  const heading = kind === "research"
    ? "Research Activity Designation"
    : "Institutional Classification";
  const explanation = kind === "research"
    ? "Describes research activity using research spending and research doctorate production. No research designation does not mean that an institution is teaching-only."
    : "Describes an institution using the degrees it awards, its fields of study, and the students it serves.";
  const sourceUrl = safeExternalHttpUrl(classification?.sourceUrl ?? "");
  const retrievedOn = classification?.retrievedOn.trim() ?? "";
  const license = classification?.license.trim() ?? "";

  return (
    <article className="rounded-md border bg-card p-4">
      <h3 className="font-semibold">{heading}</h3>
      {classification ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge variant="blue" className="whitespace-normal">
              {classification.label}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {classification.editionYear} edition
            </span>
          </div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{explanation}</p>
          <dl className="mt-3 grid gap-1 border-t pt-3 text-xs text-muted-foreground">
            <SourceDetail label="Source">
              {sourceUrl ? (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {classification.sourceName}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                <span className="font-medium text-foreground">
                  {classification.sourceName}
                </span>
              )}
            </SourceDetail>
            {classification.publishedOn ? (
              <SourceDetail label="Published">
                <time dateTime={classification.publishedOn}>
                  {formatDate(classification.publishedOn)}
                </time>
              </SourceDetail>
            ) : null}
            {retrievedOn ? (
              <SourceDetail label="Retrieved">
                <time dateTime={retrievedOn}>{formatDate(retrievedOn)}</time>
              </SourceDetail>
            ) : null}
            {license ? <SourceDetail label="License">{license}</SourceDetail> : null}
          </dl>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm font-medium">Carnegie classification not available</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {explanation} IS Jobs does not infer a classification when no matched
            Carnegie record is available.
          </p>
        </>
      )}
    </article>
  );
}

function SourceDetail({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
      <dt className="font-medium text-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function UniversityJobRow({ job }: { job: PublicJobRecord }) {
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">
        {job.seasonSlug ? (
          <Link
            href={`/seasons/${job.seasonSlug}`}
            prefetch={false}
            className="text-primary hover:underline"
          >
            {job.seasonName}
          </Link>
        ) : job.seasonName}
      </TableCell>
      <TableCell>
        <Link
          href={`/jobs/${job.slug}`}
          prefetch={false}
          className="font-medium text-primary hover:underline"
        >
          {job.positionName}
        </Link>
      </TableCell>
      <TableCell>{job.schoolDepartment || "Not provided"}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          {job.type.map((type) => (
            <Badge key={type} variant="blue">{type}</Badge>
          ))}
          <Badge variant="neutral">{titleize(job.tenureTrack)}</Badge>
        </div>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        {job.postedOn ? (
          <time dateTime={job.postedOn}>{formatDate(job.postedOn)}</time>
        ) : (
          <span className="text-muted-foreground">Not provided</span>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap">
        <JobDeadline
          deadline={job.deadline}
          isPriority={job.deadlineIsPriority}
        />
      </TableCell>
    </TableRow>
  );
}

function formatUniversityLocation(
  university: Pick<UniversityProfileRecord, "city" | "stateProvince" | "country">,
): string {
  return [university.city, university.stateProvince, university.country]
    .filter(Boolean)
    .join(", ") || "Location not provided";
}

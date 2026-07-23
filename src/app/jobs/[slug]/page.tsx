import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  History,
  LogIn,
  Pencil,
} from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { trackPublicJobAction } from "@/app/actions/applications";
import { JobDeadline } from "@/components/job-deadline";
import {
  getPersonalizedJobEditHref,
  PersonalizedJobEditButton,
} from "@/components/job-edit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { getApplicationForPublicJob } from "@/lib/db/queries";
import { getPublicPublishedJobBySlug } from "@/lib/public-data";
import type {
  PublicJobEditField,
  PublicJobEditRecord,
  PublicJobEditValue,
} from "@/lib/public-records";
import { formatDate, titleize } from "@/lib/utils";

const jobEditFieldLabels: Record<PublicJobEditField, string> = {
  positionName: "Position",
  university: "University",
  schoolDepartment: "School or department",
  url: "Original post URL",
  applicationUrl: "Application URL",
  type: "Type",
  tenureTrack: "Track",
  deadline: "Deadline",
  deadlineIsPriority: "Deadline policy",
  postedOn: "Job posted",
  region: "Region",
  seasonSlug: "Season",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const job = await getPublicPublishedJobBySlug(slug);
  if (!job) {
    notFound();
  }
  return {
    title: job.positionName,
    description: `${job.positionName} at ${job.university} — ${job.seasonName}.`,
  };
}

export default function JobDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  return JobDetailPageContent({ params });
}

export async function JobDetailPageContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const job = await getPublicPublishedJobBySlug(slug);
  if (!job) {
    notFound();
  }
  const editHrefPromise = getPersonalizedJobEditHref(job.id);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href={job.seasonSlug ? `/seasons/${job.seasonSlug}` : "/jobs"}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {job.seasonSlug ? formatBackLabel(job.seasonName) : "Back to jobs"}
        </Link>
      </Button>
      <div className="mt-4 rounded-md border bg-card">
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold sm:text-3xl">{job.positionName}</h1>
              <p className="mt-2 text-lg text-muted-foreground">{job.university}</p>
              <p className="mt-1 text-sm text-muted-foreground">{job.schoolDepartment}</p>
              {job.submitterName ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Contributed by{" "}
                  <span className="font-medium text-foreground">{job.submitterName}</span>
                </p>
              ) : null}
            </div>
            <Suspense fallback={null}>
              <PersonalizedJobEditButton jobId={job.id} editHrefPromise={editHrefPromise} />
            </Suspense>
          </div>
        </div>
        <section aria-label="Job actions" className="border-y bg-muted/30 px-4 py-3 sm:px-5">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-3">
            {job.applicationUrl ? (
              <Button
                asChild
                className="col-span-2 min-h-11 w-full sm:order-3 sm:ml-auto sm:min-h-10 sm:w-auto"
              >
                <a
                  href={job.applicationUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Apply for this job (opens in a new tab)"
                >
                  Apply on employer site<span className="sr-only"> (opens in a new tab)</span>{" "}
                  <ExternalLink aria-hidden="true" className="h-4 w-4" />
                </a>
              </Button>
            ) : null}
            <Suspense fallback={<JobTrackerButtonFallback />}>
              <PersonalizedJobTrackerButton
                jobId={job.id}
                jobSlug={job.slug}
                seasonSlug={job.seasonSlug}
              />
            </Suspense>
            <Button
              asChild
              variant="ghost"
              className="hidden min-h-10 text-primary sm:order-2 sm:inline-flex"
            >
              <a
                href={job.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open original post (opens in a new tab)"
              >
                View original posting<span className="sr-only"> (opens in a new tab)</span>{" "}
                <ExternalLink aria-hidden="true" className="h-4 w-4" />
              </a>
            </Button>
            <Suspense fallback={<JobMoreActions originalUrl={job.url} />}>
              <PersonalizedJobMoreActions
                originalUrl={job.url}
                editHrefPromise={editHrefPromise}
              />
            </Suspense>
          </div>
        </section>
        <div className="p-4 sm:p-5">
          <dl className="grid gap-3 sm:grid-cols-2">
            <Detail label="Region" value={job.region} />
            <Detail label="Season" value={job.seasonName} />
            <Detail label="Job posted" value={job.postedOn ? formatDate(job.postedOn) : "Not provided"} />
            <Detail
              label={job.deadlineIsPriority ? "Priority deadline" : "Deadline"}
              value={
                <JobDeadline
                  deadline={job.deadline}
                  isPriority={job.deadlineIsPriority}
                  explainPriority
                />
              }
            />
            <Detail label="Track" value={titleize(job.tenureTrack)} />
            <div>
              <dt className="text-xs font-semibold uppercase text-muted-foreground">Type</dt>
              <dd className="mt-1 flex flex-wrap gap-1">
                {job.type.map((type) => (
                  <Badge key={type} variant="blue">
                    {type}
                  </Badge>
                ))}
              </dd>
            </div>
          </dl>
          <div className="mt-6 border-t pt-4 text-sm leading-6 text-muted-foreground">
            <p>
              Source:{" "}
              <a
                href={job.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Original posting (opens in a new tab)"
                className="font-medium text-primary hover:underline"
              >
                Original posting<span className="sr-only"> (opens in a new tab)</span>
              </a>
              . Added to IS Jobs{" "}
              <time dateTime={job.createdAt}>{formatTimestamp(job.createdAt)}</time>. Updated{" "}
              <time dateTime={job.updatedAt}>{formatTimestamp(job.updatedAt)}</time>.
            </p>
            {job.seasonSlug ? (
              <p className="mt-1">
                Is this listing outdated or incorrect? Contact the{" "}
                <Link
                  href={`/seasons/${job.seasonSlug}#maintainers`}
                  className="font-medium text-primary hover:underline"
                >
                  season maintainers
                </Link>
                .
              </p>
            ) : null}
          </div>
          <JobEditHistory edits={job.editHistory} submitterName={job.submitterName} />
        </div>
      </div>
    </main>
  );
}

function formatBackLabel(seasonName: string): string {
  const seasonLabel = seasonName.replace(/\s+Job Market$/, "").trim();
  return seasonLabel ? `Back to ${seasonLabel} jobs` : "Back to jobs";
}

async function PersonalizedJobMoreActions({
  originalUrl,
  editHrefPromise,
}: {
  originalUrl: string;
  editHrefPromise: Promise<string | undefined>;
}) {
  return <JobMoreActions originalUrl={originalUrl} editHref={await editHrefPromise} />;
}

export function JobMoreActions({
  originalUrl,
  editHref,
}: {
  originalUrl: string;
  editHref?: string;
}) {
  const actionClassName =
    "flex min-h-10 items-center gap-2 rounded-sm px-3 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <details className="group relative min-w-0 sm:hidden">
      <summary className="flex min-h-11 w-full cursor-pointer list-none items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        More actions
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <nav
        aria-label="More job actions"
        className="absolute right-0 z-20 mt-2 grid min-w-56 rounded-md border bg-card p-2 shadow-lg"
      >
        <a
          href={originalUrl}
          target="_blank"
          rel="noreferrer"
          aria-label="View original posting (opens in a new tab)"
          className={actionClassName}
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
          View original posting
        </a>
        {editHref ? (
          <Link href={editHref} className={actionClassName}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            Edit listing
          </Link>
        ) : null}
      </nav>
    </details>
  );
}

function JobEditHistory({
  edits,
  submitterName,
}: {
  edits: PublicJobEditRecord[];
  submitterName?: string;
}) {
  return (
    <section aria-labelledby="job-edit-history-heading" className="mt-6 border-t pt-5">
      <div className="flex items-start gap-3">
        <History aria-hidden="true" className="mt-0.5 h-5 w-5 text-muted-foreground" />
        <div>
          <h2 id="job-edit-history-heading" className="font-semibold">
            Edit history
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Public listing changes are recorded here. Private account and moderation details are excluded.
          </p>
        </div>
      </div>
      {edits.length > 0 ? (
        <ol className="mt-4 space-y-4 border-l pl-5">
          {edits.map((edit, index) => (
            <li key={`${edit.editedAt}-${index}`} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[1.45rem] top-1.5 h-2 w-2 rounded-full bg-border ring-4 ring-card"
              />
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 className="text-sm font-medium">
                  {edit.kind === "published" ? "Listing published" : "Listing updated"}
                </h3>
                <time
                  dateTime={edit.editedAt}
                  className="text-xs tabular-nums text-muted-foreground"
                >
                  {formatEditTimestamp(edit.editedAt)}
                </time>
              </div>
              {edit.kind === "published" && submitterName ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Contributed by{" "}
                  <span className="font-medium text-foreground">{submitterName}</span>
                </p>
              ) : null}
              {edit.changes.length > 0 ? (
                <dl className="mt-2 space-y-2 text-sm">
                  {edit.changes.map((change) => (
                    <div key={change.field}>
                      <dt className="font-medium">{jobEditFieldLabels[change.field]}</dt>
                      <dd className="mt-0.5 grid gap-1 text-muted-foreground sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start">
                        <span className="break-words">
                          {formatEditValue(change.field, change.previousValue)}
                        </span>
                        <span aria-hidden="true" className="px-1">
                          <span className="sm:hidden">↓</span>
                          <span className="hidden sm:inline">→</span>
                        </span>
                        <span className="sr-only"> changed to </span>
                        <span className="break-words text-foreground">
                          {formatEditValue(change.field, change.newValue)}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          No edit history is available for this listing yet.
        </p>
      )}
    </section>
  );
}

async function PersonalizedJobTrackerButton({
  jobId,
  jobSlug,
  seasonSlug,
}: {
  jobId: string;
  jobSlug: string;
  seasonSlug: string;
}) {
  const currentUser = await getCurrentUser();
  const trackedApplication = currentUser
    ? await getApplicationForPublicJob(currentUser.id, jobId)
    : undefined;
  return (
    <JobTrackerButton
      jobId={jobId}
      jobSlug={jobSlug}
      seasonSlug={trackedApplication?.seasonSlug || seasonSlug}
      trackedApplicationId={trackedApplication?.id}
      signedIn={Boolean(currentUser)}
    />
  );
}

function JobTrackerButtonFallback() {
  return (
    <Button
      disabled
      variant="secondary"
      className="min-h-11 w-full border border-secondary-foreground/20 sm:order-1 sm:min-h-10 sm:w-auto"
    >
      Loading tracker…
    </Button>
  );
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatEditTimestamp(value: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(value));
}

function formatEditValue(
  field: PublicJobEditField,
  value: PublicJobEditValue,
): string {
  if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) {
    return "Not specified";
  }
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  if (field === "deadlineIsPriority") {
    return value ? "Priority, then rolling" : "Final deadline";
  }
  if (typeof value !== "string") {
    return String(value);
  }
  if (field === "deadline" || field === "postedOn") {
    return formatDate(value);
  }
  if (field === "tenureTrack") {
    return titleize(value);
  }
  return value;
}

export function JobTrackerButton({
  jobId,
  jobSlug,
  seasonSlug,
  trackedApplicationId,
  signedIn,
}: {
  jobId: string;
  jobSlug: string;
  seasonSlug: string;
  trackedApplicationId?: string;
  signedIn: boolean;
}) {
  if (trackedApplicationId) {
    return (
      <Button
        asChild
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:order-1 sm:min-h-10 sm:w-auto"
      >
        <Link
          href={`/dashboard/tracker/${trackedApplicationId}?season=${encodeURIComponent(seasonSlug)}`}
        >
          Open tracker <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        </Link>
      </Button>
    );
  }

  if (!signedIn) {
    return (
      <Button
        asChild
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:order-1 sm:min-h-10 sm:w-auto"
      >
        <Link href={`/sign-in?returnTo=${encodeURIComponent(`/jobs/${jobSlug}`)}`}>
          Sign in to track <LogIn aria-hidden="true" className="h-4 w-4" />
        </Link>
      </Button>
    );
  }

  return (
    <form action={trackPublicJobAction} className="min-w-0 sm:order-1">
      <input type="hidden" name="jobId" value={jobId} />
      <Button
        type="submit"
        variant="secondary"
        className="min-h-11 w-full border border-secondary-foreground/20 sm:min-h-10 sm:w-auto"
      >
        Save to tracker <Bookmark aria-hidden="true" className="h-4 w-4" />
      </Button>
    </form>
  );
}

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}
